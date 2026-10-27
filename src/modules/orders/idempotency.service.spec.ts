import { describe, expect, it, vi } from 'vitest';

import { stubLogger } from '../../../test/support/unit.js';
import type { RedisService } from '../../redis/redis.service.js';
import { IdempotencyService } from './idempotency.service.js';

/** Just enough Redis: SET with NX, GET, DEL. */
function fakeRedis(failDoneWrite = false) {
  const store = new Map<string, string>();
  const client = {
    set: vi.fn((key: string, value: string, ...flags: unknown[]) => {
      if (flags.includes('NX')) {
        if (store.has(key)) return Promise.resolve(null);
      } else if (failDoneWrite) return Promise.reject(new Error('redis went away'));
      store.set(key, value);
      return Promise.resolve('OK');
    }),
    get: vi.fn((key: string) => Promise.resolve(store.get(key) ?? null)),
    del: vi.fn((key: string) => Promise.resolve(store.delete(key) ? 1 : 0)),
  };
  return { redis: { client } as unknown as RedisService, store };
}

function service(failDoneWrite = false) {
  const { redis, store } = fakeRedis(failDoneWrite);
  const logger = stubLogger();
  return { idempotency: new IdempotencyService(redis, logger as never), store, logger };
}

describe('IdempotencyService', () => {
  it('runs once and replays the stored result for the same body, whatever its key order', async () => {
    const { idempotency } = service();
    const work = vi.fn().mockResolvedValue({ orderNo: 'MCS-000001' });
    const first = await idempotency.run('checkout', 'key-1', { a: 1, b: [1, 2] }, work);
    const again = await idempotency.run('checkout', 'key-1', { b: [1, 2], a: 1 }, work);
    expect(first).toEqual({ result: { orderNo: 'MCS-000001' }, replayed: false });
    expect(again).toEqual({ result: { orderNo: 'MCS-000001' }, replayed: true });
    expect(work).toHaveBeenCalledOnce();
  });

  it('refuses the key for another body and while the first request is still running', async () => {
    const { idempotency } = service();
    await idempotency.run('checkout', 'key-2', { a: 1 }, () => Promise.resolve('done'));
    await expect(
      idempotency.run('checkout', 'key-2', { a: 2 }, () => Promise.resolve('x')),
    ).rejects.toMatchObject({
      code: 'IDEMPOTENCY_MISMATCH',
    });
    let finish: (value: string) => void = () => undefined;
    const slow = idempotency.run(
      'checkout',
      'key-3',
      { a: 1 },
      () => new Promise<string>((resolve) => (finish = resolve)),
    );
    await expect(
      idempotency.run('checkout', 'key-3', { a: 1 }, () => Promise.resolve('x')),
    ).rejects.toMatchObject({
      code: 'IDEMPOTENCY_IN_PROGRESS',
      headers: { 'Retry-After': '2' },
    });
    finish('first');
    await expect(slow).resolves.toEqual({ result: 'first', replayed: false });
  });

  it('frees the key after a rejected attempt so the corrected request can use it', async () => {
    const { idempotency } = service();
    await expect(
      idempotency.run('checkout', 'key-4', { a: 1 }, () =>
        Promise.reject(new Error('PRICE_CHANGED')),
      ),
    ).rejects.toThrow();
    await expect(
      idempotency.run('checkout', 'key-4', { a: 1 }, () => Promise.resolve('ok')),
    ).resolves.toEqual({
      result: 'ok',
      replayed: false,
    });
  });

  it('keeps the key claimed when the result cannot be stored after the work succeeded', async () => {
    const { idempotency, store, logger } = service(true);
    await expect(
      idempotency.run('checkout', 'key-5', { a: 1 }, () => Promise.resolve('order')),
    ).resolves.toEqual({
      result: 'order',
      replayed: false,
    });
    expect(store.size).toBe(1);
    expect(logger.error).toHaveBeenCalledOnce();
  });
});
