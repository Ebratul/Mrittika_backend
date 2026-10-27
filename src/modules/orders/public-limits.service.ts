import { HttpStatus, Injectable } from '@nestjs/common';

import { throttleTracker } from '../../common/auth/login-backoff.js';
import { hmacSha256Hex } from '../../common/crypto/crypto.js';
import { AppError } from '../../common/errors/app-error.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import { AppConfig } from '../../config/app-config.js';
import { RateWindowService } from '../../redis/rate-window.service.js';

const HOUR_MS = 60 * 60_000;
// A household orders a few times a day at most; more from one phone in an hour is someone else's script.
const ORDERS_PER_PHONE_PER_HOUR = 5;
const BOOKINGS_PER_PHONE_PER_HOUR = 3;
// Lookups that matched nothing. Order numbers are sequential, so the phone is the secret being guessed.
const TRACK_MISSES_PER_PHONE_PER_HOUR = 10;
const TRACK_MISSES_PER_CLIENT_PER_HOUR = 30;

function tooMany(message: string, waitMs: number): AppError {
  return new AppError(
    ErrorCode.TOO_MANY_REQUESTS,
    message,
    HttpStatus.TOO_MANY_REQUESTS,
    undefined,
    {
      'Retry-After': String(Math.max(1, Math.ceil(waitMs / 1000))),
    },
  );
}

/**
 * Limits for the public order, booking and tracking routes beyond the per-client throttle: each one sends an
 * SMS to, or reveals an order of, a phone number the caller merely typed. Phones and addresses are stored
 * as HMACs.
 */
@Injectable()
export class PublicLimitsService {
  constructor(
    private readonly windows: RateWindowService,
    private readonly config: AppConfig,
  ) {}

  private hash(kind: string, value: string): string {
    return hmacSha256Hex(this.config.get('OTP_PEPPER'), `${kind}:${value}`);
  }

  private async hit(key: string, limit: number, message: string): Promise<void> {
    const result = await this.windows.tryHit(key, HOUR_MS, limit);
    if (!result.allowed) throw tooMany(message, result.waitMs);
  }

  order(phone: string): Promise<void> {
    return this.hit(
      `order:phone:${this.hash('phone', phone)}`,
      ORDERS_PER_PHONE_PER_HOUR,
      'Too many orders for this phone number; please call us',
    );
  }

  booking(phone: string): Promise<void> {
    return this.hit(
      `booking:phone:${this.hash('phone', phone)}`,
      BOOKINGS_PER_PHONE_PER_HOUR,
      'Too many requests for this phone number; please call us',
    );
  }

  private trackKeys(phone: string, ip: string | null) {
    return {
      phone: `track:miss:phone:${this.hash('phone', phone)}`,
      client: `track:miss:client:${this.hash('client', throttleTracker(ip))}`,
    };
  }

  /** Refuses tracking for a phone or client that has already guessed wrong too often this hour. */
  async assertCanTrack(phone: string, ip: string | null): Promise<void> {
    const keys = this.trackKeys(phone, ip);
    const [byPhone, byClient] = await Promise.all([
      this.windows.count(keys.phone, HOUR_MS),
      this.windows.count(keys.client, HOUR_MS),
    ]);
    if (byPhone >= TRACK_MISSES_PER_PHONE_PER_HOUR || byClient >= TRACK_MISSES_PER_CLIENT_PER_HOUR)
      throw tooMany('Too many lookups; try again later', HOUR_MS);
  }

  async trackMiss(phone: string, ip: string | null): Promise<void> {
    const keys = this.trackKeys(phone, ip);
    await Promise.all([
      this.windows.tryHit(keys.phone, HOUR_MS, TRACK_MISSES_PER_PHONE_PER_HOUR),
      this.windows.tryHit(keys.client, HOUR_MS, TRACK_MISSES_PER_CLIENT_PER_HOUR),
    ]);
  }
}
