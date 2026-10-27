import { ServiceUnavailableException } from '@nestjs/common';
import type { HealthCheckService, MemoryHealthIndicator } from '@nestjs/terminus';
import { HealthIndicatorService } from '@nestjs/terminus';
import type { PinoLogger } from 'nestjs-pino';
import { describe, expect, it, vi } from 'vitest';

import { stubLogger } from '../../../test/support/unit.js';
import { AppError } from '../../common/errors/app-error.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import type { PrismaService } from '../../prisma/prisma.service.js';
import type { RedisService } from '../../redis/redis.service.js';
import { HealthController } from './health.controller.js';
import { PrismaHealthIndicator } from './prisma.health.js';
import { RedisHealthIndicator } from './redis.health.js';

const logger = stubLogger() as unknown as PinoLogger;
const indicators = new HealthIndicatorService();

describe('PrismaHealthIndicator', () => {
  it('is up when SELECT 1 succeeds', async () => {
    const prisma = { $queryRaw: vi.fn().mockResolvedValue([{ '?column?': 1 }]) };
    const indicator = new PrismaHealthIndicator(
      prisma as unknown as PrismaService,
      indicators,
      logger,
    );
    await expect(indicator.isHealthy('database')).resolves.toEqual({ database: { status: 'up' } });
  });

  it('is down without exposing the driver error', async () => {
    const prisma = {
      $queryRaw: vi.fn().mockRejectedValue(new Error('connect ECONNREFUSED 10.0.0.3:5432')),
    };
    const indicator = new PrismaHealthIndicator(
      prisma as unknown as PrismaService,
      indicators,
      logger,
    );
    await expect(indicator.isHealthy('database')).resolves.toEqual({
      database: { status: 'down', message: 'unreachable' },
    });
  });
});

describe('RedisHealthIndicator', () => {
  it('is up when PING answers', async () => {
    const redis = { ping: vi.fn().mockResolvedValue('PONG') };
    const indicator = new RedisHealthIndicator(
      redis as unknown as RedisService,
      indicators,
      logger,
    );
    await expect(indicator.isHealthy('redis')).resolves.toEqual({ redis: { status: 'up' } });
  });

  it('is down when PING fails', async () => {
    const redis = { ping: vi.fn().mockRejectedValue(new Error('timeout')) };
    const indicator = new RedisHealthIndicator(
      redis as unknown as RedisService,
      indicators,
      logger,
    );
    await expect(indicator.isHealthy('redis')).resolves.toEqual({
      redis: { status: 'down', message: 'unreachable' },
    });
  });
});

describe('HealthController', () => {
  function controller(check: HealthCheckService['check']): HealthController {
    const health = { check } as unknown as HealthCheckService;
    const memory = { checkHeap: vi.fn() } as unknown as MemoryHealthIndicator;
    return new HealthController(
      health,
      memory,
      {} as unknown as PrismaHealthIndicator,
      {} as unknown as RedisHealthIndicator,
    );
  }

  it('returns the terminus result when every check is up', async () => {
    const result = { status: 'ok' as const, info: {}, error: {}, details: {} };
    await expect(controller(vi.fn().mockResolvedValue(result)).check()).resolves.toBe(result);
  });

  it('turns a failed check into SERVICE_UNAVAILABLE with the results as details', async () => {
    const failure = { status: 'error', error: { redis: { status: 'down' } } };
    const error = await controller(
      vi.fn().mockRejectedValue(new ServiceUnavailableException(failure)),
    )
      .check()
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(AppError);
    expect(error).toMatchObject({ code: ErrorCode.SERVICE_UNAVAILABLE, details: failure });
    expect((error as AppError).getStatus()).toBe(503);
  });

  it('rethrows unexpected errors', async () => {
    const unexpected = new Error('bug');
    await expect(controller(vi.fn().mockRejectedValue(unexpected)).check()).rejects.toBe(
      unexpected,
    );
  });

  it('reports liveness without dependencies', () => {
    expect(controller(vi.fn()).live()).toEqual({ status: 'ok' });
  });
});
