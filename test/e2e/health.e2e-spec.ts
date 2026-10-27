import { Controller, Get, Query } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { Public } from '../../src/common/decorators/public.decorator.js';
import { Paginated } from '../../src/common/dto/paginated.js';
import {
  type PaginationQuery,
  paginationQuerySchema,
} from '../../src/common/dto/pagination-query.dto.js';
import { createTestApp, resetRedis } from './app.js';

const UUID = /^[0-9a-f-]{36}$/;

// Exercises the global pipe, envelope and filter through real HTTP; not part of the app.
@Public()
@Controller('probe')
class ProbeController {
  @Get()
  list(@Query({ schema: paginationQuerySchema }) query: PaginationQuery): Paginated<number> {
    return new Paginated([1, 2, 3], 40, query.page, query.pageSize);
  }

  @Get('crash')
  crash(): never {
    throw new Error('database password is hunter2');
  }
}

describe('HTTP foundation', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await createTestApp({ controllers: [ProbeController] });
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /api/v1/health reports database, redis and memory as up', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/health').expect(200);
    expect(response.body).toMatchObject({
      status: 'ok',
      info: {
        database: { status: 'up' },
        redis: { status: 'up' },
        memory_heap: { status: 'up' },
      },
    });
    expect(response.headers['x-request-id']).toMatch(UUID);
  });

  it('GET /api/v1/health/live answers without touching dependencies', async () => {
    await request(app.getHttpServer()).get('/api/v1/health/live').expect(200, { status: 'ok' });
  });

  it('returns the standard error shape for an unknown route', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/nope').expect(404);
    expect(response.body).toEqual({
      statusCode: 404,
      code: 'NOT_FOUND',
      message: 'Cannot GET /api/v1/nope',
      requestId: response.headers['x-request-id'],
      timestamp: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/) as unknown,
    });
  });

  it('echoes a caller-supplied x-request-id in the header and the error body', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/nope')
      .set('x-request-id', 'checkout-retry-2')
      .expect(404);
    expect(response.headers['x-request-id']).toBe('checkout-retry-2');
    expect(response.body).toMatchObject({ requestId: 'checkout-retry-2' });
  });

  it('replaces a malformed x-request-id', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/health/live')
      .set('x-request-id', 'not valid!')
      .expect(200);
    expect(response.headers['x-request-id']).toMatch(UUID);
  });

  it('rejects invalid query parameters with VALIDATION_FAILED and field paths', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/probe?page=0&pageSize=7')
      .expect(400);
    expect(response.body).toMatchObject({
      statusCode: 400,
      code: 'VALIDATION_FAILED',
      message: 'Request validation failed',
      details: [
        { path: 'page', message: expect.any(String) as unknown },
        { path: 'pageSize', message: expect.any(String) as unknown },
      ],
      requestId: expect.stringMatching(UUID) as unknown,
    });
  });

  it('wraps paginated results in data and meta', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/probe?page=2&pageSize=9')
      .expect(200, { data: [1, 2, 3], meta: { page: 2, pageSize: 9, total: 40, totalPages: 5 } });
  });

  it('reports malformed JSON as BAD_REQUEST in the standard shape', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/probe')
      .set('content-type', 'application/json')
      .send('{"broken":')
      .expect(400);
    expect(response.body).toMatchObject({ statusCode: 400, code: 'BAD_REQUEST' });
  });

  it('rejects bodies over 1 MB as PAYLOAD_TOO_LARGE', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/probe')
      .set('content-type', 'application/json')
      .send(JSON.stringify({ blob: 'x'.repeat(1024 * 1024) }))
      .expect(413);
    expect(response.body).toMatchObject({ code: 'PAYLOAD_TOO_LARGE' });
  });

  it('hides unexpected errors behind INTERNAL_ERROR', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/probe/crash').expect(500);
    expect(response.body).toMatchObject({
      statusCode: 500,
      code: 'INTERNAL_ERROR',
      message: 'Internal server error',
    });
    expect(JSON.stringify(response.body)).not.toContain('hunter2');
  });

  it.each(['/', '/favicon.ico', '/v1/health'])(
    'answers %s outside the API prefix with the JSON error shape',
    async (path) => {
      const response = await request(app.getHttpServer()).get(path).expect(404);
      expect(response.headers['content-type']).toMatch(/^application\/json/);
      expect(response.body).toMatchObject({
        statusCode: 404,
        code: 'NOT_FOUND',
        message: `Cannot GET ${path}`,
        requestId: response.headers['x-request-id'],
      });
    },
  );

  it('sends security headers', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/health/live').expect(200);
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['content-security-policy']).toContain("default-src 'self'");
  });
});

describe('health with redis down', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    // Nothing listens on port 1, so every PING fails while the database stays reachable.
    app = await createTestApp({ env: { REDIS_URL: 'redis://127.0.0.1:1' } });
  });

  afterAll(async () => {
    await app.close();
  });

  it('answers 503 SERVICE_UNAVAILABLE with the failing check in details', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/health').expect(503);
    expect(response.body).toMatchObject({
      statusCode: 503,
      code: 'SERVICE_UNAVAILABLE',
      message: 'Health check failed',
      details: {
        status: 'error',
        info: { database: { status: 'up' } },
        error: { redis: { status: 'down', message: 'unreachable' } },
      },
    });
  });

  it('keeps liveness at 200', async () => {
    await request(app.getHttpServer()).get('/api/v1/health/live').expect(200);
  });
});

describe('health with the database down', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await createTestApp({
      env: { DATABASE_URL: 'postgresql://user:pass@127.0.0.1:1/unreachable' },
    });
  });

  afterAll(async () => {
    await app.close();
  });

  it('answers 503 within the connection timeout, naming only the database', async () => {
    const started = Date.now();
    const response = await request(app.getHttpServer()).get('/api/v1/health').expect(503);
    expect(Date.now() - started).toBeLessThan(3000);
    expect(response.body).toMatchObject({
      code: 'SERVICE_UNAVAILABLE',
      details: {
        info: { redis: { status: 'up' } },
        error: { database: { status: 'down', message: 'unreachable' } },
      },
    });
  });
});

describe('rate limiting and X-Forwarded-For', () => {
  async function hitThreeTimes(trustProxy: string): Promise<number[]> {
    const app = await createTestApp({
      controllers: [ProbeController],
      env: { THROTTLE_LIMIT: '2', TRUST_PROXY: trustProxy },
    });
    try {
      await resetRedis(app);
      const statuses: number[] = [];
      for (const forwardedFor of ['203.0.113.1', '203.0.113.2', '203.0.113.3']) {
        const response = await request(app.getHttpServer())
          .get('/api/v1/probe')
          .set('x-forwarded-for', forwardedFor);
        statuses.push(response.status);
      }
      return statuses;
    } finally {
      await app.close();
    }
  }

  it('ignores a spoofed X-Forwarded-For when no proxy is trusted', async () => {
    expect(await hitThreeTimes('false')).toEqual([200, 200, 429]);
  });

  it('counts each forwarded client separately behind a trusted proxy', async () => {
    expect(await hitThreeTimes('loopback')).toEqual([200, 200, 200]);
  });
});
