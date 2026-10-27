import { createHmac } from 'node:crypto';

import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { LOCK_AFTER_FAILURES, LOCK_MS, MAX_DELAY_MS } from '../../src/common/auth/login-backoff.js';
import { UserRole } from '../../src/generated/prisma/client.js';
import { ROTATION_GRACE_MS } from '../../src/modules/auth/refresh-token.service.js';
import {
  type AuthTestKit,
  bearer,
  createAuthTestApp,
  createStaff,
  loginStaff,
  ORIGIN,
  refreshCookie,
  setCookieLine,
  STAFF_PASSWORD,
  uniqueEmail,
  withCsrf,
} from './support/auth.js';

let kit: AuthTestKit;
const server = () => kit.app.getHttpServer();

beforeAll(async () => {
  kit = await createAuthTestApp();
});

afterAll(async () => {
  await kit.close();
});

beforeEach(async () => {
  await kit.reset();
});

function login(email: string, password: string) {
  return withCsrf(request(server()).post('/api/v1/auth/staff/login')).send({ email, password });
}

function refresh(cookie: string, subject = 'staff') {
  return withCsrf(request(server()).post('/api/v1/auth/refresh'))
    .set('Cookie', cookie)
    .send({ subject });
}

describe('staff login', () => {
  it('returns an access token, the profile and an httpOnly refresh cookie scoped to the auth routes', async () => {
    const user = await createStaff(kit, { role: UserRole.ACCOUNTANT });
    const response = await login(user.email.toUpperCase(), STAFF_PASSWORD).expect(200);

    expect(response.body).toMatchObject({
      expiresIn: 900,
      user: { id: user.id, email: user.email, role: 'ACCOUNTANT', mustChangePassword: false },
    });
    expect((response.body as { user: { permissions: string[] } }).user.permissions).toContain(
      'payments:write',
    );
    expect(response.body).not.toHaveProperty('user.passwordHash');
    const cookie = ([] as string[])
      .concat(response.headers['set-cookie'] ?? [])
      .find((c) => c.startsWith('mcs_rt='));
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);
    expect(cookie).toMatch(/Path=\/api\/v1\/auth/);
    expect(cookie).toMatch(/Expires=/);

    const me = await request(server())
      .get('/api/v1/auth/me')
      .set(...bearer((response.body as { accessToken: string }).accessToken))
      .expect(200);
    expect(me.body).toMatchObject({ kind: 'staff', id: user.id });
  });

  it('answers wrong password, unknown email and inactive account identically', async () => {
    const active = await createStaff(kit);
    const inactive = await createStaff(kit, { isActive: false });
    const bodies = [
      (await login(active.email, 'not the password at all').expect(401)).body,
      (await login(uniqueEmail('ghost'), STAFF_PASSWORD).expect(401)).body,
      (await login(inactive.email, STAFF_PASSWORD).expect(401)).body,
    ].map(
      ({ statusCode, code, message }: { statusCode: number; code: string; message: string }) => ({
        statusCode,
        code,
        message,
      }),
    );
    expect(bodies).toEqual(
      Array(3).fill({
        statusCode: 401,
        code: 'INVALID_CREDENTIALS',
        message: 'Email or password is incorrect',
      }),
    );
  });

  it('audits failures with a hashed email and never the password', async () => {
    const user = await createStaff(kit);
    await login(user.email, 'wrong-password-123').expect(401);
    const row = await kit.prisma.auditLog.findFirstOrThrow({
      where: { action: 'auth.login.failed', entityId: user.id },
      orderBy: { createdAt: 'desc' },
    });
    expect(row.after).toMatchObject({ reason: 'wrong_password', network: '127.0.0.0/24' });
    expect((row.after as { emailRef?: string }).emailRef).toMatch(/^[0-9a-f]{32}$/);
    expect(JSON.stringify(row)).not.toContain('wrong-password-123');
    expect(JSON.stringify(row)).not.toContain(user.email);
  });

  it('rejects requests without the CSRF header or from an unknown origin', async () => {
    const user = await createStaff(kit);
    await request(server())
      .post('/api/v1/auth/staff/login')
      .set('Origin', ORIGIN)
      .send({ email: user.email, password: STAFF_PASSWORD })
      .expect(403);
    const bad = await request(server())
      .post('/api/v1/auth/staff/login')
      .set('X-Requested-With', 'mcs')
      .set('Origin', 'https://evil.example')
      .send({ email: user.email, password: STAFF_PASSWORD })
      .expect(403);
    expect(bad.body).toMatchObject({ code: 'CSRF_FAILED' });
    // Without Origin, the Referer's origin counts.
    await request(server())
      .post('/api/v1/auth/staff/login')
      .set('X-Requested-With', 'mcs')
      .set('Referer', `${ORIGIN}/admin/login`)
      .send({ email: user.email, password: STAFF_PASSWORD })
      .expect(200);
  });
});

describe('login backoff and lock', () => {
  it('backs off after five failures, the same way for unknown emails, and resets on success', async () => {
    const user = await createStaff(kit);
    const ghost = uniqueEmail('ghost');
    for (const email of [user.email, ghost]) {
      await kit.resetThrottle();
      for (let i = 0; i < 6; i += 1) await login(email, 'wrong password!!').expect(401);
      const blocked = await login(email, STAFF_PASSWORD).expect(429);
      expect(blocked.body).toMatchObject({
        code: 'TOO_MANY_ATTEMPTS',
        details: { retryAfterSeconds: 2 },
      });
      expect(blocked.headers['retry-after']).toBe('2');
    }
    expect(
      (await kit.prisma.user.findUniqueOrThrow({ where: { id: user.id } })).failedLoginCount,
    ).toBe(6);

    kit.clock.advance(2000);
    await login(user.email, STAFF_PASSWORD).expect(200);
    const after = await kit.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect([after.failedLoginCount, after.lockedUntil]).toEqual([0, null]);
  });

  it('locks for fifteen minutes after twenty failures, even with the right password', async () => {
    const user = await createStaff(kit);
    for (let i = 0; i < LOCK_AFTER_FAILURES; i += 1) {
      if (i % 9 === 0) await kit.resetThrottle();
      await login(user.email, 'wrong password!!').expect(401);
      kit.clock.advance(MAX_DELAY_MS);
    }
    const locked = await kit.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(locked.lockedUntil).not.toBeNull();

    kit.clock.advance(-MAX_DELAY_MS + 60_000);
    const response = await login(user.email, STAFF_PASSWORD).expect(429);
    // Within a second of the expected wait: the requests themselves take wall-clock time.
    expect(
      Math.abs(Number(response.headers['retry-after']) - (LOCK_MS / 1000 - 60)),
    ).toBeLessThanOrEqual(1);

    kit.clock.advance(LOCK_MS);
    await login(user.email, STAFF_PASSWORD).expect(200);
  });
});

describe('backoff under concurrency and across networks', () => {
  it('counts parallel guesses: a burst cannot slip past the backoff', async () => {
    const user = await createStaff(kit);
    const burst = await Promise.all(
      Array.from({ length: 9 }, () => login(user.email, 'parallel guess!!')),
    );
    const statuses = burst.map((response) => response.status).sort();
    // Five free attempts plus the sixth, which starts the backoff; the rest wait.
    expect(statuses.filter((status) => status === 401)).toHaveLength(6);
    expect(statuses.filter((status) => status === 429)).toHaveLength(3);
  });

  it('does not lock the owner out from another network', async () => {
    const proxied = await createAuthTestApp({ env: { TRUST_PROXY: 'loopback' } });
    try {
      await proxied.reset();
      const user = await createStaff(proxied);
      const from = (ip: string, password: string) =>
        withCsrf(request(proxied.app.getHttpServer()).post('/api/v1/auth/staff/login'))
          .set('X-Forwarded-For', ip)
          .send({ email: user.email, password });
      for (let i = 0; i < 6; i += 1) await from('198.51.100.7', 'attacker guess!!').expect(401);
      await from('198.51.100.8', STAFF_PASSWORD).expect(429);
      await from('203.0.113.20', STAFF_PASSWORD).expect(200);
    } finally {
      await proxied.close();
    }
  });
});

describe('refresh rotation', () => {
  it('rotates the token and keeps the account signed in', async () => {
    const user = await createStaff(kit);
    const session = await loginStaff(kit, user.email);
    const first = await refresh(session.cookie).expect(200);
    const rotated = refreshCookie(first);
    expect(rotated).not.toBe(session.cookie);
    await request(server())
      .get('/api/v1/auth/me')
      .set(...bearer((first.body as { accessToken: string }).accessToken))
      .expect(200);
    await refresh(rotated).expect(200);
  });

  it('hands a duplicate refresh inside the grace window the same successor (two tabs)', async () => {
    const user = await createStaff(kit);
    const session = await loginStaff(kit, user.email);
    const [first, second] = await Promise.all([refresh(session.cookie), refresh(session.cookie)]);
    expect([first.status, second.status]).toEqual([200, 200]);
    const successor = refreshCookie(first);
    expect(refreshCookie(second)).toBe(successor);
    await refresh(successor).expect(200);
  });

  it('revokes the whole family when a rotated token is reused later', async () => {
    const user = await createStaff(kit);
    const session = await loginStaff(kit, user.email);
    const successor = refreshCookie(await refresh(session.cookie).expect(200));
    kit.clock.advance(ROTATION_GRACE_MS + 1000);

    const reuse = await refresh(session.cookie).expect(401);
    expect(reuse.body).toMatchObject({ code: 'TOKEN_INVALID' });
    await refresh(successor).expect(401);
    expect(
      await kit.prisma.auditLog.count({
        where: { action: 'auth.refresh.reuse', actorId: user.id },
      }),
    ).toBe(1);
  });

  it('expires refresh tokens after the staff lifetime and access tokens after fifteen minutes', async () => {
    const user = await createStaff(kit);
    const session = await loginStaff(kit, user.email);
    kit.clock.advance(15 * 60_000 + 1000);
    await request(server())
      .get('/api/v1/auth/me')
      .set(...bearer(session.accessToken))
      .expect(401);
    kit.clock.advance(7 * 24 * 60 * 60_000);
    await refresh(session.cookie).expect(401);
  });

  it('needs the CSRF header, a cookie and the matching subject', async () => {
    const user = await createStaff(kit);
    const session = await loginStaff(kit, user.email);
    await request(server())
      .post('/api/v1/auth/refresh')
      .set('Cookie', session.cookie)
      .set('Origin', ORIGIN)
      .send({ subject: 'staff' })
      .expect(403);
    await withCsrf(request(server()).post('/api/v1/auth/refresh'))
      .send({ subject: 'staff' })
      .expect(401);
    await refresh(session.cookie, 'customer').expect(401);
  });

  it('ends the session of a deactivated account', async () => {
    const user = await createStaff(kit);
    const session = await loginStaff(kit, user.email);
    await kit.prisma.user.update({ where: { id: user.id }, data: { isActive: false } });
    await refresh(session.cookie).expect(401);
  });
});

describe('logout', () => {
  it('ends this device session and clears the cookie', async () => {
    const user = await createStaff(kit);
    const session = await loginStaff(kit, user.email);
    const response = await withCsrf(request(server()).post('/api/v1/auth/logout'))
      .set('Cookie', session.cookie)
      .send({ subject: 'staff' })
      .expect(204);
    expect(([] as string[]).concat(response.headers['set-cookie'] ?? []).join()).toMatch(
      /mcs_rt=;/,
    );
    await refresh(session.cookie).expect(401);
  });

  it('logout-all invalidates every access and refresh token at once', async () => {
    const user = await createStaff(kit);
    const laptop = await loginStaff(kit, user.email);
    const phone = await loginStaff(kit, user.email);
    await request(server())
      .post('/api/v1/auth/logout-all')
      .set(...bearer(laptop.accessToken))
      .expect(204);
    await request(server())
      .get('/api/v1/auth/me')
      .set(...bearer(phone.accessToken))
      .expect(401);
    await refresh(phone.cookie).expect(401);
    await refresh(laptop.cookie).expect(401);
  });
});

describe('session hint cookie', () => {
  function expectHint(response: request.Response): void {
    const hint = setCookieLine(response, 'mcs_staff');
    expect(hint).toMatch(/^mcs_staff=1;/);
    expect(hint).toMatch(/HttpOnly/);
    expect(hint).toMatch(/SameSite=Lax/);
    expect(hint).toMatch(/Path=\/;/);
    const expires = (line: string | undefined) => /Expires=([^;]+)/.exec(line ?? '')?.[1];
    expect(expires(hint)).toBeDefined();
    expect(expires(hint)).toBe(expires(setCookieLine(response, 'mcs_rt')));
  }

  function expectHintCleared(response: request.Response): void {
    const hint = setCookieLine(response, 'mcs_staff');
    expect(hint).toMatch(/^mcs_staff=;/);
    expect(hint).toMatch(/Path=\/;/);
    expect(hint).toMatch(/Expires=Thu, 01 Jan 1970/);
  }

  it('sets mcs_staff with the refresh cookie on login and renews it on refresh', async () => {
    const user = await createStaff(kit);
    const signedIn = await login(user.email, STAFF_PASSWORD).expect(200);
    expectHint(signedIn);
    expect(setCookieLine(signedIn, 'mcs_customer')).toBeUndefined();
    expectHint(await refresh(refreshCookie(signedIn)).expect(200));
  });

  it('clears mcs_staff on logout, logout-all and a failed refresh', async () => {
    const user = await createStaff(kit);
    const first = await loginStaff(kit, user.email);
    expectHintCleared(
      await withCsrf(request(server()).post('/api/v1/auth/logout'))
        .set('Cookie', first.cookie)
        .send({ subject: 'staff' })
        .expect(204),
    );
    expectHintCleared(await refresh(first.cookie).expect(401));

    const second = await loginStaff(kit, user.email);
    expectHintCleared(
      await request(server())
        .post('/api/v1/auth/logout-all')
        .set(...bearer(second.accessToken))
        .expect(204),
    );
  });
});

describe('change password', () => {
  function change(token: string, currentPassword: string, newPassword: string) {
    return request(server())
      .post('/api/v1/auth/staff/change-password')
      .set(...bearer(token))
      .send({ currentPassword, newPassword });
  }

  it('checks the current password and the policy', async () => {
    const user = await createStaff(kit, { name: 'Salma Begum' });
    const session = await loginStaff(kit, user.email);
    await change(session.accessToken, 'not my password', 'a long new password 7').expect(401);
    const weak = await change(session.accessToken, STAFF_PASSWORD, 'salma-1234567').expect(422);
    expect(weak.body).toMatchObject({
      code: 'PASSWORD_POLICY',
      details: [{ path: 'newPassword', message: 'must not contain your name' }],
    });
    await change(session.accessToken, STAFF_PASSWORD, 'password123').expect(422);
  });

  it('ends other sessions, returns a new one and audits without secrets', async () => {
    const user = await createStaff(kit);
    const other = await loginStaff(kit, user.email);
    const current = await loginStaff(kit, user.email);
    const response = await change(
      current.accessToken,
      STAFF_PASSWORD,
      'new monsoon password 2026',
    ).expect(200);
    const fresh = (response.body as { accessToken: string }).accessToken;

    await request(server())
      .get('/api/v1/auth/me')
      .set(...bearer(current.accessToken))
      .expect(401);
    await refresh(other.cookie).expect(401);
    await request(server())
      .get('/api/v1/auth/me')
      .set(...bearer(fresh))
      .expect(200);
    await refresh(refreshCookie(response)).expect(200);
    await login(user.email, STAFF_PASSWORD).expect(401);
    await login(user.email, 'new monsoon password 2026').expect(200);

    const audit = await kit.prisma.auditLog.findFirstOrThrow({
      where: { action: 'auth.password.changed', entityId: user.id },
    });
    expect(JSON.stringify(audit)).not.toMatch(/monsoon|accessToken/);
  });

  it('keeps a user with a temporary password to the password change', async () => {
    const user = await createStaff(kit, { role: UserRole.SUPER_ADMIN, mustChangePassword: true });
    const session = await loginStaff(kit, user.email);
    const blocked = await request(server())
      .get('/api/v1/admin/staff')
      .set(...bearer(session.accessToken))
      .expect(403);
    expect(blocked.body).toMatchObject({ code: 'MUST_CHANGE_PASSWORD' });
    const me = await request(server())
      .get('/api/v1/auth/me')
      .set(...bearer(session.accessToken))
      .expect(200);
    expect(me.body).toMatchObject({ mustChangePassword: true });

    const changed = await change(
      session.accessToken,
      STAFF_PASSWORD,
      'first real password 99',
    ).expect(200);
    await request(server())
      .get('/api/v1/admin/staff')
      .set(...bearer((changed.body as { accessToken: string }).accessToken))
      .expect(200);
  });
});

describe('access tokens', () => {
  function signHs256(payload: object, secret: string): string {
    const encode = (part: object) => Buffer.from(JSON.stringify(part)).toString('base64url');
    const unsigned = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode(payload)}`;
    return `${unsigned}.${createHmac('sha256', secret).update(unsigned).digest('base64url')}`;
  }

  it('rejects a missing token, a tampered token, alg none and a foreign signature', async () => {
    const user = await createStaff(kit, { role: UserRole.SUPER_ADMIN });
    const { accessToken } = await loginStaff(kit, user.email);
    const [header, payload] = accessToken.split('.');
    const now = Math.floor(Date.now() / 1000);
    const claims = {
      sub: user.id,
      typ: 'staff',
      aud: 'staff',
      iss: 'mrittika-api',
      tv: 0,
      role: 'SUPER_ADMIN',
      iat: now,
      exp: now + 600,
    };
    const unsignedNone = `${Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url')}.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.`;

    const missing = await request(server()).get('/api/v1/admin/staff').expect(401);
    expect(missing.body).toMatchObject({ code: 'UNAUTHORIZED' });
    for (const token of [
      `${header ?? ''}.${payload ?? ''}.AAAA`,
      unsignedNone,
      signHs256(claims, 'some-other-secret-0123456789abcdefghij'),
    ]) {
      const response = await request(server())
        .get('/api/v1/admin/staff')
        .set(...bearer(token))
        .expect(401);
      expect(response.body).toMatchObject({ code: 'TOKEN_INVALID' });
    }
  });
});
