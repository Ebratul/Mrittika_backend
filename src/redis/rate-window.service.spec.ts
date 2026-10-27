import { describe, expect, it, vi } from 'vitest';

import { Clock } from '../common/time/clock.js';
import { RateWindowService } from './rate-window.service.js';
import type { RedisService } from './redis.service.js';

function serviceWith(reply: [number, number]) {
  const client = {
    eval: vi.fn(() => Promise.resolve(reply)),
    del: vi.fn(() => Promise.resolve(1)),
  };
  const clock = new Clock();
  vi.spyOn(clock, 'now').mockReturnValue(new Date(1_000_000));
  return { service: new RateWindowService({ client } as unknown as RedisService, clock), client };
}

describe('RateWindowService', () => {
  it('records a hit on the application clock', async () => {
    const { service, client } = serviceWith([1, 0]);
    await expect(service.tryHit('otp:x', 60_000, 1)).resolves.toEqual({ allowed: true, waitMs: 0 });
    expect(client.eval).toHaveBeenCalledWith(
      expect.any(String),
      1,
      'window:otp:x',
      1_000_000,
      60_000,
      1,
      expect.any(String),
    );
  });

  it('reports how long until the window has room', async () => {
    const { service } = serviceWith([0, 42_000]);
    await expect(service.tryHit('otp:x', 60_000, 1)).resolves.toEqual({
      allowed: false,
      waitMs: 42_000,
    });
  });

  it('clears a window', async () => {
    const { service, client } = serviceWith([1, 0]);
    await service.clear('login:account:abc');
    expect(client.del).toHaveBeenCalledWith('window:login:account:abc');
  });
});
