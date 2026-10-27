import type { PinoLogger } from 'nestjs-pino';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { stubLogger, testConfig } from '../../test/support/unit.js';
import { RedisService } from './redis.service.js';

function createService(): { service: RedisService; logger: ReturnType<typeof stubLogger> } {
  const logger = stubLogger();
  return { service: new RedisService(testConfig(), logger as unknown as PinoLogger), logger };
}

describe('RedisService', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('does not connect until the first command', () => {
    const { service } = createService();
    expect(service.client.status).toBe('wait');
  });

  it('returns the PING reply', async () => {
    const { service } = createService();
    vi.spyOn(service.client, 'ping').mockResolvedValue('PONG');
    await expect(service.ping()).resolves.toBe('PONG');
  });

  it('fails fast when Redis does not answer, and swallows the late rejection', async () => {
    const { service } = createService();
    let rejectLate: (error: Error) => void = () => undefined;
    vi.spyOn(service.client, 'ping').mockReturnValue(
      new Promise<'PONG'>((_, reject) => {
        rejectLate = reject;
      }),
    );
    await expect(service.ping(10)).rejects.toThrow('Redis did not answer PING within 10 ms');
    rejectLate(new Error('connection closed'));
  });

  it('logs connection errors instead of crashing on an unhandled error event', () => {
    const { service, logger } = createService();
    service.client.emit('error', new Error('ECONNREFUSED'));
    expect(logger.warn).toHaveBeenCalledWith(
      { err: expect.any(Error) as unknown },
      'Redis connection error',
    );
  });

  it('disconnects a client that never connected and quits a connected one', async () => {
    const idle = createService().service;
    const disconnect = vi.spyOn(idle.client, 'disconnect').mockImplementation(() => undefined);
    await idle.onApplicationShutdown();
    expect(disconnect).toHaveBeenCalledOnce();

    const connected = createService().service;
    Object.assign(connected.client, { status: 'ready' });
    const quit = vi.spyOn(connected.client, 'quit').mockResolvedValue('OK');
    await connected.onApplicationShutdown();
    expect(quit).toHaveBeenCalledOnce();

    const closed = createService().service;
    Object.assign(closed.client, { status: 'end' });
    const closedQuit = vi.spyOn(closed.client, 'quit');
    await closed.onApplicationShutdown();
    expect(closedQuit).not.toHaveBeenCalled();
  });
});
