import { describe, expect, it, vi } from 'vitest';

import { stubLogger } from '../../test/support/unit.js';
import type { RedisService } from './redis.service.js';
import { RedisThrottlerStorage } from './redis-throttler.storage.js';

function storageWith(evalResult: () => Promise<unknown>) {
  const logger = stubLogger();
  const evalScript = vi.fn(evalResult);
  const redis = { client: { eval: evalScript } } as unknown as RedisService;
  return { storage: new RedisThrottlerStorage(redis, logger as never), evalScript, logger };
}

describe('RedisThrottlerStorage', () => {
  it('converts the script reply from milliseconds to seconds', async () => {
    const { storage, evalScript } = storageWith(() => Promise.resolve([3, 41_200, 0, 0]));
    await expect(storage.increment('ip', 60_000, 10, 60_000, 'default')).resolves.toEqual({
      totalHits: 3,
      timeToExpire: 42,
      isBlocked: false,
      timeToBlockExpire: 0,
    });
    expect(evalScript).toHaveBeenCalledWith(
      expect.any(String),
      2,
      'throttle:default:ip',
      'throttle:default:ip:blocked',
      60_000,
      10,
      60_000,
    );
  });

  it('reports a block', async () => {
    const { storage } = storageWith(() => Promise.resolve([11, -2, 1, 59_001]));
    await expect(storage.increment('ip', 60_000, 10, 60_000, 'default')).resolves.toEqual({
      totalHits: 11,
      timeToExpire: 0,
      isBlocked: true,
      timeToBlockExpire: 60,
    });
  });

  it('fails open and logs when Redis is unreachable', async () => {
    const { storage, logger } = storageWith(() => Promise.reject(new Error('ECONNREFUSED')));
    await expect(storage.increment('ip', 60_000, 10, 60_000, 'default')).resolves.toMatchObject({
      isBlocked: false,
      timeToExpire: 60,
    });
    expect(logger.warn).toHaveBeenCalledOnce();
  });
});
