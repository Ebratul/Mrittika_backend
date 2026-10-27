import { readFileSync } from 'node:fs';

import { Controller, Get } from '@nestjs/common';
import { HealthCheckService, MemoryHealthIndicator } from '@nestjs/terminus';
import { Test } from '@nestjs/testing';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { ApiPaginated } from '../common/decorators/api-paginated.decorator.js';
import { HealthController } from '../modules/health/health.controller.js';
import { PrismaHealthIndicator } from '../modules/health/prisma.health.js';
import { RedisHealthIndicator } from '../modules/health/redis.health.js';
import { createOpenApiDocument } from './openapi.document.js';

@Controller('dishes')
class DishesController {
  @Get()
  @ApiPaginated(z.object({ nameBn: z.string() }))
  list(): unknown[] {
    return [];
  }
}

async function buildDocument() {
  const moduleRef = await Test.createTestingModule({
    controllers: [DishesController, HealthController],
    providers: [
      HealthCheckService,
      MemoryHealthIndicator,
      PrismaHealthIndicator,
      RedisHealthIndicator,
    ].map((provide) => ({ provide, useValue: {} })),
  }).compile();
  const app = moduleRef.createNestApplication();
  const document = createOpenApiDocument(app);
  await app.close();
  return document;
}

describe('createOpenApiDocument', () => {
  it('carries the package version, auth schemes and the ErrorResponse component', async () => {
    const document = await buildDocument();
    const manifest = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };
    expect(document.info).toMatchObject({
      title: 'Mrittika Catering API',
      version: manifest.version,
    });
    expect(Object.keys(document.components?.securitySchemes ?? {})).toEqual([
      'staff',
      'customer',
      'mcs_rt',
      'mcs_crt',
    ]);
    expect(document.components?.schemas?.ErrorResponse).toMatchObject({
      type: 'object',
      required: ['statusCode', 'code', 'message', 'requestId', 'timestamp'],
    });
    expect(JSON.stringify(document)).not.toContain('#/definitions/');
  });

  it('documents @ApiPaginated routes with the data/meta envelope', async () => {
    const document = await buildDocument();
    const schema = JSON.stringify(document.paths['/dishes']?.get?.responses['200']);
    expect(schema).toContain('"data"');
    expect(schema).toContain('"totalPages"');
    expect(schema).toContain('"nameBn"');
  });

  it('documents the health 503 as ErrorResponse, which is what the filter sends', async () => {
    const document = await buildDocument();
    expect(document.paths['/health']?.get?.responses['503']).toMatchObject({
      content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } },
    });
  });
});
