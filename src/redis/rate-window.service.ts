import { randomUUID } from 'node:crypto';

import { Injectable } from '@nestjs/common';

import { Clock } from '../common/time/clock.js';
import { RedisService } from './redis.service.js';

// Sliding window: drop entries older than the window; when full, answer how long until the oldest entry
// leaves it; otherwise record this hit. Returns {allowed, waitMs}.
const HIT = `
local now = tonumber(ARGV[1])
local window = tonumber(ARGV[2])
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now - window)
if redis.call('ZCARD', KEYS[1]) >= tonumber(ARGV[3]) then
  local oldest = redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')
  return {0, tonumber(oldest[2]) + window - now}
end
redis.call('ZADD', KEYS[1], now, ARGV[4])
redis.call('PEXPIRE', KEYS[1], window)
return {1, 0}
`;

// Same window as HIT, read-only: how many hits are inside it now.
const COUNT = `
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', tonumber(ARGV[1]) - tonumber(ARGV[2]))
return redis.call('ZCARD', KEYS[1])
`;

export interface WindowHit {
  allowed: boolean;
  /** Milliseconds until the window has room again; 0 when allowed. */
  waitMs: number;
}

/**
 * Per-key limits measured on the application clock (OTP per phone and per IP, sign-ins per account), so
 * tests can move time instead of sleeping.
 */
@Injectable()
export class RateWindowService {
  constructor(
    private readonly redis: RedisService,
    private readonly clock: Clock,
  ) {}

  /** Records a hit when the window has room; never records a refused hit. */
  async tryHit(key: string, windowMs: number, limit: number): Promise<WindowHit> {
    const [allowed, waitMs] = (await this.redis.client.eval(
      HIT,
      1,
      this.key(key),
      this.clock.now().getTime(),
      windowMs,
      limit,
      randomUUID(),
    )) as [number, number];
    return { allowed: allowed === 1, waitMs: Math.max(waitMs, 0) };
  }

  /** Hits currently inside the window, without recording one (lockouts check before they count). */
  async count(key: string, windowMs: number): Promise<number> {
    return (await this.redis.client.eval(
      COUNT,
      1,
      this.key(key),
      this.clock.now().getTime(),
      windowMs,
    )) as number;
  }

  async clear(key: string): Promise<void> {
    await this.redis.client.del(this.key(key));
  }

  private key(key: string): string {
    return `window:${key}`;
  }
}
