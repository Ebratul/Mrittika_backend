import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { hmacSha256Hex } from '../../src/common/crypto/crypto.js';
import { OTP_LIMITS, OTP_MAX_ATTEMPTS } from '../../src/modules/auth/customer-otp.service.js';
import {
  type AuthTestKit,
  bearer,
  createAuthTestApp,
  loginCustomer,
  refreshCookie,
  setCookieLine,
  staffSession,
  uniquePhone,
  withCsrf,
} from './support/auth.js';

let kit: AuthTestKit;
const server = () => kit.app.getHttpServer();
const MINUTE = 60_000;
const GENERIC = { message: 'If this number can receive SMS, a code has been sent.' };

beforeAll(async () => {
  kit = await createAuthTestApp();
});

afterAll(async () => {
  await kit.close();
});

beforeEach(async () => {
  await kit.reset();
});

function requestCode(phone: string, ip?: string) {
  const test = request(server()).post('/api/v1/auth/customer/otp/request');
  return (ip ? test.set('X-Forwarded-For', ip) : test).send({ phone });
}

function verify(phone: string, code: string) {
  return withCsrf(request(server()).post('/api/v1/auth/customer/otp/verify')).send({ phone, code });
}

describe('OTP request', () => {
  it('answers 202 with the same body for new, known and blocked numbers, and texts only the allowed ones', async () => {
    const fresh = uniquePhone();
    const blocked = uniquePhone();
    await kit.prisma.customer.create({ data: { phone: blocked, isBlocked: true } });

    for (const phone of [fresh, blocked]) {
      const response = await requestCode(phone).expect(202);
      expect(response.body).toEqual(GENERIC);
    }
    expect(kit.sms.countFor(fresh)).toBe(1);
    expect(kit.sms.countFor(blocked)).toBe(0);
    expect(kit.sms.lastCodeFor(fresh)).toMatch(/^\d{6}$/);
  });

  it('stores only an HMAC of the code and never queues it as a notification', async () => {
    const phone = uniquePhone();
    await requestCode(phone).expect(202);
    const code = kit.sms.lastCodeFor(phone);
    const row = await kit.prisma.otpCode.findFirstOrThrow({
      where: { phone },
      orderBy: { createdAt: 'desc' },
    });
    expect(row.codeHash).toBe(hmacSha256Hex(process.env.OTP_PEPPER ?? '', code));
    expect(row.codeHash).not.toContain(code);
    expect(row.ipHash).toMatch(/^[0-9a-f]{64}$/);
    expect(await kit.prisma.notification.count({ where: { to: phone } })).toBe(0);
  });

  it('sends at most one code a minute and five an hour per number, silently', async () => {
    const phone = uniquePhone();
    await requestCode(phone).expect(202);
    await requestCode(phone).expect(202);
    expect(kit.sms.countFor(phone)).toBe(1);

    for (let i = 0; i < OTP_LIMITS.perPhonePerHour + 2; i += 1) {
      kit.clock.advance(MINUTE + 1000);
      await kit.resetThrottle();
      await requestCode(phone).expect(202);
    }
    expect(kit.sms.countFor(phone)).toBe(OTP_LIMITS.perPhonePerHour);
  });

  it('limits a network to twenty requests an hour with 429', async () => {
    for (let i = 0; i < OTP_LIMITS.perIpPerHour; i += 1) {
      if (i % 9 === 0) await kit.resetThrottle();
      await requestCode(uniquePhone()).expect(202);
    }
    await kit.resetThrottle();
    const limited = await requestCode(uniquePhone()).expect(429);
    expect(limited.body).toMatchObject({ code: 'TOO_MANY_REQUESTS' });
    expect(Number(limited.headers['retry-after'])).toBeGreaterThan(3500);
  });

  it('rejects anything that is not a Bangladeshi mobile number', async () => {
    const response = await requestCode('12345').expect(400);
    expect(response.body).toMatchObject({
      code: 'VALIDATION_FAILED',
      details: [{ path: 'phone' }],
    });
  });
});

describe('OTP verify', () => {
  it('signs a new customer in with any spelling of the number and Bangla digits in the code', async () => {
    const phone = uniquePhone();
    await requestCode(`+88 ${phone.slice(0, 5)}-${phone.slice(5)}`).expect(202);
    const code = kit.sms
      .lastCodeFor(phone)
      .replace(/\d/g, (digit) => '০১২৩৪৫৬৭৮৯'.charAt(Number(digit)));

    const response = await verify(phone, code).expect(200);
    expect(response.body).toMatchObject({ expiresIn: 1800, customer: { phone, name: null } });
    expect(refreshCookie(response, 'mcs_crt')).toMatch(/^mcs_crt=/);
    const customer = await kit.prisma.customer.findUniqueOrThrow({ where: { phone } });
    expect(customer.lastLoginAt).not.toBeNull();

    const token = (response.body as { accessToken: string }).accessToken;
    await request(server())
      .get('/api/v1/customers/me')
      .set(...bearer(token))
      .expect(200);
    // A customer token never opens a staff route.
    await request(server())
      .get('/api/v1/admin/customers')
      .set(...bearer(token))
      .expect(401);
  });

  it('answers a wrong code, an unknown number and an expired code the same way', async () => {
    const phone = uniquePhone();
    await requestCode(phone).expect(202);
    const code = kit.sms.lastCodeFor(phone);
    const wrong = code === '000000' ? '111111' : '000000';

    const bodies = [
      (await verify(phone, wrong).expect(401)).body,
      (await verify(uniquePhone(), code).expect(401)).body,
    ];
    kit.clock.advance(5 * MINUTE + 1000);
    bodies.push((await verify(phone, code).expect(401)).body);
    expect(
      bodies.map((body: { code: string; message: string }) => [body.code, body.message]),
    ).toEqual(Array(3).fill(['INVALID_OTP', 'The code is wrong or has expired']));
  });

  it('burns the code after five wrong attempts', async () => {
    const phone = uniquePhone();
    await requestCode(phone).expect(202);
    const code = kit.sms.lastCodeFor(phone);
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < OTP_MAX_ATTEMPTS; i += 1) await verify(phone, wrong).expect(401);
    await verify(phone, code).expect(401);
  });

  it('accepts only the newest code, and each code once', async () => {
    const phone = uniquePhone();
    await requestCode(phone).expect(202);
    const first = kit.sms.lastCodeFor(phone);
    kit.clock.advance(MINUTE + 1000);
    await requestCode(phone).expect(202);
    const second = kit.sms.lastCodeFor(phone);

    if (first !== second) await verify(phone, first).expect(401);
    await verify(phone, second).expect(200);
    await verify(phone, second).expect(401);
  });

  it('needs the CSRF header', async () => {
    const phone = uniquePhone();
    await requestCode(phone).expect(202);
    await request(server())
      .post('/api/v1/auth/customer/otp/verify')
      .send({ phone, code: kit.sms.lastCodeFor(phone) })
      .expect(403);
  });
});

describe('demo customer', () => {
  const DEMO = '01516509402';
  const DEMO_CODE = '123456';
  let demoKit: AuthTestKit;

  beforeAll(async () => {
    demoKit = await createAuthTestApp({
      env: { DEMO_CUSTOMER_PHONE: DEMO, DEMO_CUSTOMER_CODE: DEMO_CODE },
    });
  });

  afterAll(async () => {
    await demoKit.close();
  });

  function call(path: 'request' | 'verify', body: object, kitUnderTest: AuthTestKit = demoKit) {
    return withCsrf(
      request(kitUnderTest.app.getHttpServer()).post(`/api/v1/auth/customer/otp/${path}`),
    ).send(body);
  }

  it('sends no SMS to the demo number and signs it in with the demo code, in any spelling', async () => {
    await call('request', { phone: '+880 1516-509402' }).expect(202);
    expect(demoKit.sms.sent).toHaveLength(0);
    const response = await call('verify', { phone: '+880 1516-509402', code: DEMO_CODE }).expect(
      200,
    );
    expect(response.body).toMatchObject({ expiresIn: 1800, customer: { phone: DEMO } });
    expect(refreshCookie(response, 'mcs_crt')).toMatch(/^mcs_crt=/);
    await request(demoKit.app.getHttpServer())
      .get('/api/v1/customers/me')
      .set(...bearer((response.body as { accessToken: string }).accessToken))
      .expect(200);
  });

  it('refuses a wrong code, the demo code for another number, and the demo code when none is configured', async () => {
    expect((await call('verify', { phone: DEMO, code: '654321' }).expect(401)).body).toMatchObject({
      code: 'INVALID_OTP',
    });
    await call('verify', { phone: uniquePhone(), code: DEMO_CODE }).expect(401);
    await call('verify', { phone: DEMO, code: DEMO_CODE }, kit).expect(401);
  });
});

describe('customer sessions', () => {
  it('refreshes with the customer cookie, and a staff token cannot read customer routes', async () => {
    const phone = uniquePhone();
    const session = await loginCustomer(kit, phone);
    const refreshed = await withCsrf(request(server()).post('/api/v1/auth/refresh'))
      .set('Cookie', session.cookie)
      .send({ subject: 'customer' })
      .expect(200);
    expect(refreshCookie(refreshed, 'mcs_crt')).not.toBe(session.cookie);
    await withCsrf(request(server()).post('/api/v1/auth/refresh'))
      .set('Cookie', session.cookie)
      .send({ subject: 'staff' })
      .expect(401);

    const staff = await staffSession(kit, 'SUPER_ADMIN');
    await request(server())
      .get('/api/v1/customers/me')
      .set(...bearer(staff.accessToken))
      .expect(401);
  });

  it('ends every session when the customer is blocked, and blocks the next sign-in', async () => {
    const phone = uniquePhone();
    const session = await loginCustomer(kit, phone);
    const admin = await staffSession(kit, 'MANAGER');
    const customer = await kit.prisma.customer.findUniqueOrThrow({ where: { phone } });

    await request(server())
      .post(`/api/v1/admin/customers/${customer.id}/block`)
      .set(...bearer(admin.accessToken))
      .send({ reason: 'test block' })
      .expect(200);
    await request(server())
      .get('/api/v1/customers/me')
      .set(...bearer(session.accessToken))
      .expect(401);
    await withCsrf(request(server()).post('/api/v1/auth/refresh'))
      .set('Cookie', session.cookie)
      .send({ subject: 'customer' })
      .expect(401);

    kit.clock.advance(MINUTE + 1000);
    await requestCode(phone).expect(202);
    expect(kit.sms.countFor(phone)).toBe(1);
  });

  it('sets the mcs_customer hint with the refresh cookie and clears it on logout', async () => {
    const phone = uniquePhone();
    await requestCode(phone).expect(202);
    const signedIn = await verify(phone, kit.sms.lastCodeFor(phone)).expect(200);
    const hint = setCookieLine(signedIn, 'mcs_customer');
    expect(hint).toMatch(/^mcs_customer=1;/);
    expect(hint).toMatch(/Path=\/;/);
    expect(hint).toMatch(/HttpOnly/);
    expect(setCookieLine(signedIn, 'mcs_staff')).toBeUndefined();

    const refreshed = await withCsrf(request(server()).post('/api/v1/auth/refresh'))
      .set('Cookie', refreshCookie(signedIn, 'mcs_crt'))
      .send({ subject: 'customer' })
      .expect(200);
    expect(setCookieLine(refreshed, 'mcs_customer')).toMatch(/^mcs_customer=1;/);

    const loggedOut = await withCsrf(request(server()).post('/api/v1/auth/logout'))
      .set('Cookie', refreshCookie(refreshed, 'mcs_crt'))
      .send({ subject: 'customer' })
      .expect(204);
    expect(setCookieLine(loggedOut, 'mcs_customer')).toMatch(/^mcs_customer=;/);
  });

  it('logout-all ends the customer sessions', async () => {
    const session = await loginCustomer(kit, uniquePhone());
    const response = await request(server())
      .post('/api/v1/auth/logout-all')
      .set(...bearer(session.accessToken))
      .expect(204);
    expect(setCookieLine(response, 'mcs_customer')).toMatch(/^mcs_customer=;/);
    await request(server())
      .get('/api/v1/customers/me')
      .set(...bearer(session.accessToken))
      .expect(401);
  });
});
