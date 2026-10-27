import { HttpStatus, Injectable } from '@nestjs/common';

import {
  ACCOUNT_ATTEMPTS_PER_HOUR,
  clientNetwork,
  FREE_FAILURES,
  LOCK_AFTER_FAILURES,
  LOCK_MS,
  MAX_DELAY_MS,
} from '../../common/auth/login-backoff.js';
import { hmacSha256Hex } from '../../common/crypto/crypto.js';
import { AppError } from '../../common/errors/app-error.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import { Clock } from '../../common/time/clock.js';
import { AppConfig } from '../../config/app-config.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { RateWindowService } from '../../redis/rate-window.service.js';
import { RedisService } from '../../redis/redis.service.js';

const STATE_TTL_MS = 24 * 60 * 60_000;
const HOUR_MS = 60 * 60_000;

// Checks the wait and counts the attempt in one step, so parallel requests cannot all pass the check
// before any of them is counted. Returns {waitMs, attempts, lockedUntil}. A successful sign-in deletes the
// key afterwards, which refunds the attempt.
const RESERVE = `
local now = tonumber(ARGV[1])
local free, lockAfter = tonumber(ARGV[2]), tonumber(ARGV[3])
local maxDelay, lockMs, ttl = tonumber(ARGV[4]), tonumber(ARGV[5]), tonumber(ARGV[6])
local state = redis.call('HMGET', KEYS[1], 'attempts', 'lastAt', 'lockedUntil')
local attempts, lastAt, lockedUntil = tonumber(state[1]) or 0, tonumber(state[2]), tonumber(state[3])
if lockedUntil then
  if lockedUntil > now then return {lockedUntil - now, attempts, lockedUntil} end
  attempts, lastAt = 0, nil
end
if lastAt and attempts > free then
  local wait = lastAt + math.min(math.pow(2, attempts - free) * 1000, maxDelay) - now
  if wait > 0 then return {wait, attempts, 0} end
end
attempts = attempts + 1
if attempts >= lockAfter then
  redis.call('HSET', KEYS[1], 'attempts', 0, 'lastAt', now, 'lockedUntil', now + lockMs)
  redis.call('PEXPIRE', KEYS[1], ttl)
  return {0, attempts, now + lockMs}
end
redis.call('HSET', KEYS[1], 'attempts', attempts, 'lastAt', now)
redis.call('HDEL', KEYS[1], 'lockedUntil')
redis.call('PEXPIRE', KEYS[1], ttl)
return {0, attempts, 0}
`;

export interface LoginReservation {
  email: string;
  network: string;
  /** Set when this attempt started a lock for the network. */
  lockedUntil: Date | null;
}

function tooManyAttempts(waitMs: number): AppError {
  const seconds = Math.max(1, Math.ceil(waitMs / 1000));
  return new AppError(
    ErrorCode.TOO_MANY_ATTEMPTS,
    'Too many failed attempts; try again later',
    HttpStatus.TOO_MANY_REQUESTS,
    { retryAfterSeconds: seconds },
    { 'Retry-After': String(seconds) },
  );
}

/**
 * Sign-in backoff for staff. The strict counter is per account and client network, so a stranger who
 * knows an email cannot lock the owner out from elsewhere; a looser per-account window caps distributed
 * guessing. Unknown emails are counted exactly like real ones. Fails closed when Redis is down.
 */
@Injectable()
export class LoginAttemptsService {
  constructor(
    private readonly redis: RedisService,
    private readonly windows: RateWindowService,
    private readonly prisma: PrismaService,
    private readonly config: AppConfig,
    private readonly clock: Clock,
  ) {}

  /** Stable, keyed reference to an email for Redis keys and audit rows; the email itself is never stored. */
  emailRef(email: string): string {
    return hmacSha256Hex(this.config.get('OTP_PEPPER'), `login:${email}`).slice(0, 32);
  }

  private networkKey(email: string, network: string): string {
    return `login:net:${this.emailRef(email)}:${network}`;
  }

  private accountWindow(email: string): string {
    return `login:account:${this.emailRef(email)}`;
  }

  /** Counts this attempt before the password is checked; TOO_MANY_ATTEMPTS while backing off or locked. */
  async reserve(email: string, ip: string | null): Promise<LoginReservation> {
    const network = clientNetwork(ip);
    const [waitMs, , lockedUntil] = (await this.redis.client.eval(
      RESERVE,
      1,
      this.networkKey(email, network),
      this.clock.now().getTime(),
      FREE_FAILURES,
      LOCK_AFTER_FAILURES,
      MAX_DELAY_MS,
      LOCK_MS,
      STATE_TTL_MS,
    )) as [number, number, number];
    if (waitMs > 0) throw tooManyAttempts(waitMs);
    const account = await this.windows.tryHit(
      this.accountWindow(email),
      HOUR_MS,
      ACCOUNT_ATTEMPTS_PER_HOUR,
    );
    if (!account.allowed) throw tooManyAttempts(account.waitMs);
    return { email, network, lockedUntil: lockedUntil > 0 ? new Date(lockedUntil) : null };
  }

  /** Mirrors a failed attempt to the account row, for admins and for restarts. */
  async recordFailure(reservation: LoginReservation, userId: string | null): Promise<void> {
    if (!userId) return;
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        failedLoginCount: { increment: 1 },
        lastFailedLoginAt: this.clock.now(),
        ...(reservation.lockedUntil && { lockedUntil: reservation.lockedUntil }),
      },
    });
  }

  /** Refunds the network's attempts after a correct password. The account window keeps counting. */
  async succeed(reservation: LoginReservation, userId: string): Promise<void> {
    await this.redis.client.del(this.networkKey(reservation.email, reservation.network));
    await this.prisma.user.update({
      where: { id: userId },
      data: { failedLoginCount: 0, lastFailedLoginAt: null, lockedUntil: null },
    });
  }

  /** Clears every counter of an account (admin password reset, `pnpm auth:unlock`). */
  async clear(email: string, userId: string | null): Promise<void> {
    const pattern = `login:net:${this.emailRef(email)}:*`;
    let cursor = '0';
    do {
      const [next, keys] = await this.redis.client.scan(cursor, 'MATCH', pattern, 'COUNT', 100);
      if (keys.length > 0) await this.redis.client.del(...keys);
      cursor = next;
    } while (cursor !== '0');
    await this.windows.clear(this.accountWindow(email));
    if (userId) {
      await this.prisma.user.update({
        where: { id: userId },
        data: { failedLoginCount: 0, lastFailedLoginAt: null, lockedUntil: null },
      });
    }
  }
}
