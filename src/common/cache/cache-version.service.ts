import { Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';

import { RedisService } from '../../redis/redis.service.js';

const KEY = (tag: string) => `cache:version:${tag}`;

/** A counter per tag, raised on every admin change, so the frontend knows which cached pages are stale. */
@Injectable()
export class CacheVersionService {
  constructor(
    private readonly redis: RedisService,
    @InjectPinoLogger(CacheVersionService.name) private readonly logger: PinoLogger,
  ) {}

  /** Never fails the admin change that triggered it: a missed bump only delays revalidation. */
  async bump(...tags: string[]): Promise<void> {
    const unique = [...new Set(tags)];
    if (unique.length === 0) return;
    try {
      const multi = this.redis.client.multi();
      for (const tag of unique) multi.incr(KEY(tag));
      await multi.exec();
    } catch (error) {
      this.logger.warn({ err: error, tags: unique }, 'Cache version bump failed');
    }
  }

  async versions(tags: readonly string[]): Promise<Record<string, number>> {
    if (tags.length === 0) return {};
    const values = await this.redis.client.mget(tags.map(KEY));
    return Object.fromEntries(tags.map((tag, index) => [tag, Number(values[index] ?? 0)]));
  }
}
