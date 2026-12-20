import { randomUUID } from 'node:crypto';

import type { NestExpressApplication } from '@nestjs/platform-express';
import request, { type Response, type Test } from 'supertest';

import { Clock } from '../../../src/common/time/clock.js';
import { type User, UserRole } from '../../../src/generated/prisma/client.js';
import type { SmsProvider } from '../../../src/modules/auth/auth.interface.js';
import { PasswordService } from '../../../src/modules/auth/password.service.js';
import { SMS_PROVIDER } from '../../../src/modules/auth/sms/sms.provider.js';
import { PrismaService } from '../../../src/prisma/prisma.service.js';
import { RedisService } from '../../../src/redis/redis.service.js';
import { createTestApp, resetRedis, type TestAppOptions } from '../app.js';

export const ORIGIN = 'http://localhost:3000';
export const STAFF_PASSWORD = 'bakery-lantern 2026 river';

/** Moves time forward for tokens, OTPs and backoff without sleeping. */
export class ManualClock extends Clock {
  private offsetMs = 0;

  override now(): Date {
    return new Date(Date.now() + this.offsetMs);
  }

  advance(ms: number): void {
    this.offsetMs += ms;
  }
}

export class CapturingSms implements SmsProvider {
  readonly sent: { to: string; text: string }[] = [];

  send(to: string, text: string): Promise<void> {
    this.sent.push({ to, text });
    return Promise.resolve();
  }

  lastCodeFor(phone: string): string {
    const message = this.sent.filter((sms) => sms.to === phone).at(-1);
    const code = /(\d{6})/.exec(message?.text ?? '')?.[1];
    if (!code) throw new Error(`No code sent to ${phone}`);
    return code;
  }

  countFor(phone: string): number {
    return this.sent.filter((sms) => sms.to === phone).length;
  }
}

export interface AuthTestKit {
  app: NestExpressApplication;
  clock: ManualClock;
  sms: CapturingSms;
  prisma: PrismaService;
  close(): Promise<void>;
  reset(): Promise<void>;
  /** Clears only the per-IP route limits, keeping login backoff and OTP windows. */
  resetThrottle(): Promise<void>;
}

export async function createAuthTestApp(options: TestAppOptions = {}): Promise<AuthTestKit> {
  const clock = new ManualClock();
  const sms = new CapturingSms();
  const app = await createTestApp({
    ...options,
    overrides: [[Clock, clock], [SMS_PROVIDER, sms], ...(options.overrides ?? [])],
  });
  return {
    app,
    clock,
    sms,
    prisma: app.get(PrismaService),
    close: () => app.close(),
    reset: () => resetRedis(app),
    resetThrottle: async () => {
      const redis = app.get(RedisService).client;
      const keys = await redis.keys('throttle:*');
      if (keys.length > 0) await redis.del(...keys);
    },
  };
}

/** Adds the header and Origin that every refresh-cookie route requires. */
export function withCsrf(test: Test): Test {
  return test.set('X-Requested-With', 'mcs').set('Origin', ORIGIN);
}

let sequence = 0;

export function uniqueEmail(prefix = 'staff'): string {
  sequence += 1;
  return `${prefix}-${String(sequence)}-${randomUUID().slice(0, 8)}@test.example`;
}

/** A phone number no other test uses: 0199 followed by seven digits from a counter and the clock. */
export function uniquePhone(): string {
  sequence += 1;
  return `0199${String((Date.now() + sequence) % 10_000_000).padStart(7, '0')}`;
}

export async function createStaff(
  kit: AuthTestKit,
  data: Partial<Pick<User, 'role' | 'isActive' | 'mustChangePassword' | 'riderId' | 'name'>> & {
    password?: string;
  } = {},
): Promise<User> {
  const { password = STAFF_PASSWORD, ...rest } = data;
  return kit.prisma.user.create({
    data: {
      email: uniqueEmail(),
      name: 'Test Staff',
      role: UserRole.MANAGER,
      passwordHash: await kit.app.get(PasswordService).hash(password),
      ...rest,
    },
  });
}

/** The whole Set-Cookie line for `name`, attributes included. */
export function setCookieLine(response: Response, name: string): string | undefined {
  return ([] as string[])
    .concat(response.headers['set-cookie'] ?? [])
    .find((line) => line.startsWith(`${name}=`));
}

/** The refresh cookie as "name=value", ready for a Cookie header. */
export function refreshCookie(response: Response, name = 'mcs_rt'): string {
  const raw = ([] as string[]).concat(response.headers['set-cookie'] ?? []);
  const cookie = raw.find((line) => line.startsWith(`${name}=`));
  if (!cookie) throw new Error(`No ${name} cookie set`);
  return cookie.split(';')[0] ?? '';
}

export interface StaffSession {
  accessToken: string;
  cookie: string;
}

export async function loginStaff(
  kit: AuthTestKit,
  email: string,
  password = STAFF_PASSWORD,
): Promise<StaffSession> {
  const response = await withCsrf(request(kit.app.getHttpServer()).post('/api/v1/auth/staff/login'))
    .send({ email, password })
    .expect(200);
  return {
    accessToken: (response.body as { accessToken: string }).accessToken,
    cookie: refreshCookie(response),
  };
}

export async function staffSession(
  kit: AuthTestKit,
  role: UserRole,
): Promise<StaffSession & { user: User }> {
  const user = await createStaff(kit, { role });
  return { ...(await loginStaff(kit, user.email)), user };
}

export async function loginCustomer(kit: AuthTestKit, phone: string): Promise<StaffSession> {
  const server = kit.app.getHttpServer();
  await request(server).post('/api/v1/auth/customer/otp/request').send({ phone }).expect(202);
  const response = await withCsrf(request(server).post('/api/v1/auth/customer/otp/verify'))
    .send({ phone, code: kit.sms.lastCodeFor(phone) })
    .expect(200);
  return {
    accessToken: (response.body as { accessToken: string }).accessToken,
    cookie: refreshCookie(response, 'mcs_crt'),
  };
}

export function bearer(token: string): [string, string] {
  return ['Authorization', `Bearer ${token}`];
}
