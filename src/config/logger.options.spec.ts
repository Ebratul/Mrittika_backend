import type { IncomingMessage } from 'node:http';

import { pino } from 'pino';
import type { Options } from 'pino-http';
import { describe, expect, it } from 'vitest';

import { testConfig } from '../../test/support/unit.js';
import { loggerOptions } from './logger.options.js';

function httpOptions(env: NodeJS.ProcessEnv = {}): Options {
  return loggerOptions(testConfig(env)).pinoHttp as Options;
}

function request(url: string, headers: Record<string, string> = {}): IncomingMessage {
  return { url, headers } as unknown as IncomingMessage;
}

describe('loggerOptions', () => {
  it('uses the normalised x-request-id as the log request id', () => {
    const genReqId = httpOptions().genReqId as (req: IncomingMessage) => unknown;
    expect(genReqId(request('/api/v1/x', { 'x-request-id': 'abc-1' }))).toBe('abc-1');
  });

  it('skips health checks in the request log', () => {
    const autoLogging = httpOptions().autoLogging as { ignore: (req: IncomingMessage) => boolean };
    expect(autoLogging.ignore(request('/api/v1/health/live'))).toBe(true);
    expect(autoLogging.ignore(request('/api/v1/health'))).toBe(true);
    expect(autoLogging.ignore(request('/api/v1/products'))).toBe(false);
  });

  it('logs only method, url, id and address of a request, and the status of a response', () => {
    const serializers = httpOptions().serializers as Record<string, (value: unknown) => unknown>;
    const req = serializers.req?.({
      id: 'r1',
      method: 'GET',
      url: '/x',
      remoteAddress: '10.0.0.5',
      headers: { authorization: 'Bearer secret' },
    });
    expect(req).toEqual({ id: 'r1', method: 'GET', url: '/x', remoteAddress: '10.0.0.5' });
    expect(serializers.res?.({ statusCode: 201, headers: { 'set-cookie': 'x' } })).toEqual({
      statusCode: 201,
    });
  });

  it('pretty-prints only in development and honours LOG_LEVEL', () => {
    expect(httpOptions({ NODE_ENV: 'development' }).transport).toMatchObject({
      target: 'pino-pretty',
    });
    expect(httpOptions({ NODE_ENV: 'production' }).transport).toBeUndefined();
    expect(httpOptions({ LOG_LEVEL: 'warn' }).level).toBe('warn');
  });

  it('redacts credentials at the top level and one level down', () => {
    const lines: string[] = [];
    const sink = { write: (line: string) => lines.push(line) };
    const logger = pino({ redact: httpOptions().redact }, sink);

    logger.info(
      {
        password: 'p1',
        phone: '01712345678',
        to: '017****5678',
        body: { otp: '123456', refreshToken: 'r1', contactPhone: '01712345678', name: 'Rahim' },
        err: {
          headers: {
            authorization: 'Bearer a',
            cookie: 'mcs_rt=b',
            'set-cookie': 'c',
            accept: '*/*',
          },
        },
      },
      'x',
    );

    const entry = JSON.parse(lines[0] ?? '{}') as Record<string, unknown>;
    expect(entry.password).toBe('[redacted]');
    expect(entry.phone).toBe('[redacted]');
    expect(entry.to).toBe('017****5678');
    expect(entry.body).toEqual({
      otp: '[redacted]',
      refreshToken: '[redacted]',
      contactPhone: '[redacted]',
      name: 'Rahim',
    });
    expect(entry.err).toEqual({
      headers: {
        authorization: '[redacted]',
        cookie: '[redacted]',
        'set-cookie': '[redacted]',
        accept: '*/*',
      },
    });
  });
});
