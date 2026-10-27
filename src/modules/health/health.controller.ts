import { Controller, Get, HttpStatus, ServiceUnavailableException } from '@nestjs/common';
import { ApiOkResponse, ApiServiceUnavailableResponse, ApiTags } from '@nestjs/swagger';
import {
  HealthCheck,
  type HealthCheckResult,
  HealthCheckService,
  MemoryHealthIndicator,
} from '@nestjs/terminus';
import { SkipThrottle } from '@nestjs/throttler';

import { Public } from '../../common/decorators/public.decorator.js';
import { AppError } from '../../common/errors/app-error.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import { PrismaHealthIndicator } from './prisma.health.js';
import { RedisHealthIndicator } from './redis.health.js';

const HEAP_LIMIT_BYTES = 512 * 1024 * 1024;

@ApiTags('health')
@Public()
@Controller('health')
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly memory: MemoryHealthIndicator,
    private readonly database: PrismaHealthIndicator,
    private readonly redis: RedisHealthIndicator,
  ) {}

  @Get()
  // Declared above @HealthCheck() so it replaces terminus' raw 503 body with the shape the filter sends.
  @ApiServiceUnavailableResponse({
    description: 'A dependency is down; details holds the check results',
    schema: { $ref: '#/components/schemas/ErrorResponse' },
  })
  @HealthCheck()
  async check(): Promise<HealthCheckResult> {
    try {
      return await this.health.check([
        () => this.database.isHealthy('database'),
        () => this.redis.isHealthy('redis'),
        () => this.memory.checkHeap('memory_heap', HEAP_LIMIT_BYTES),
      ]);
    } catch (error) {
      if (error instanceof ServiceUnavailableException) {
        throw new AppError(
          ErrorCode.SERVICE_UNAVAILABLE,
          'Health check failed',
          HttpStatus.SERVICE_UNAVAILABLE,
          error.getResponse(),
        );
      }
      throw error;
    }
  }

  // The container healthcheck calls this every 30 s.
  @SkipThrottle()
  @Get('live')
  @ApiOkResponse({ description: 'The process is up; dependencies are not checked' })
  live(): { status: 'ok' } {
    return { status: 'ok' };
  }
}
