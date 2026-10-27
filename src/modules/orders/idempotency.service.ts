import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';

import { sha256Hex } from '../../common/crypto/crypto.js';
import { AppError } from '../../common/errors/app-error.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import { RedisService } from '../../redis/redis.service.js';

const DONE_TTL_S = 24 * 60 * 60;
// Longer than a request may run (REQUEST_TIMEOUT_MS, 30 s by default); a crashed request frees the key.
const PENDING_TTL_S = 60;

type Entry<T> =
  { state: 'pending'; bodyHash: string } | { state: 'done'; bodyHash: string; result: T };

/** JSON with sorted keys, so the same body always hashes the same. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, field]) => field !== undefined)
      .sort(([a], [b]) => a.localeCompare(b));
    return `{${entries.map(([key, field]) => `${JSON.stringify(key)}:${canonical(field)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

/**
 * Idempotency-Key handling for checkout (D1): the first request with a key runs, a repeat with the same body
 * gets the stored result for 24 hours, a repeat with another body is refused.
 */
export interface IdempotentResult<T> {
  result: T;
  /** True when the stored result of an earlier request is returned (answered 200, not 201). */
  replayed: boolean;
}

@Injectable()
export class IdempotencyService {
  constructor(
    private readonly redis: RedisService,
    @InjectPinoLogger(IdempotencyService.name) private readonly logger: PinoLogger,
  ) {}

  async run<T>(
    scope: string,
    key: string,
    body: unknown,
    work: () => Promise<T>,
  ): Promise<IdempotentResult<T>> {
    const redisKey = `idem:${scope}:${sha256Hex(key)}`;
    const bodyHash = sha256Hex(canonical(body));
    const pending: Entry<T> = { state: 'pending', bodyHash };
    const claimed = await this.redis.client.set(
      redisKey,
      JSON.stringify(pending),
      'EX',
      PENDING_TTL_S,
      'NX',
    );
    if (claimed !== 'OK')
      return { result: await this.replay<T>(redisKey, bodyHash), replayed: true };
    let result: T;
    try {
      result = await work();
    } catch (error) {
      // A rejected checkout (price changed, lead time) may be corrected and sent again with the same key.
      await this.redis.client.del(redisKey);
      throw error;
    }
    // The order exists now; whatever happens next, the key must not be freed for a second one.
    const done: Entry<T> = { state: 'done', bodyHash, result };
    await this.redis.client
      .set(redisKey, JSON.stringify(done), 'EX', DONE_TTL_S)
      .catch((error: unknown) => {
        this.logger.error({ err: error, scope }, 'Could not store an idempotent result');
      });
    return { result, replayed: false };
  }

  private async replay<T>(redisKey: string, bodyHash: string): Promise<T> {
    const raw = await this.redis.client.get(redisKey);
    const entry = raw ? (JSON.parse(raw) as Entry<T>) : null;
    if (entry && entry.bodyHash !== bodyHash) {
      throw new AppError(
        ErrorCode.IDEMPOTENCY_MISMATCH,
        'This Idempotency-Key was used for a different order',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }
    if (entry?.state === 'done') return entry.result;
    throw new AppError(
      ErrorCode.IDEMPOTENCY_IN_PROGRESS,
      'This order is still being placed; try again in a moment',
      HttpStatus.CONFLICT,
      undefined,
      { 'Retry-After': '2' },
    );
  }
}
