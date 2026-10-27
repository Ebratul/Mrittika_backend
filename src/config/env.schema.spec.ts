import { describe, expect, it } from 'vitest';

import { EnvValidationError, parseEnv } from './env.schema.js';

const REQUIRED = {
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
  REDIS_URL: 'redis://localhost:6379',
};

function problemsOf(source: NodeJS.ProcessEnv): readonly string[] {
  try {
    parseEnv(source);
  } catch (error) {
    if (error instanceof EnvValidationError) return error.problems;
    throw error;
  }
  return [];
}

describe('parseEnv', () => {
  it('applies safe defaults when only the required keys are set', () => {
    const env = parseEnv(REQUIRED);
    expect(env).toMatchObject({
      NODE_ENV: 'production',
      PORT: 4000,
      API_PREFIX: 'api',
      CORS_ORIGINS: [],
      TRUST_PROXY: false,
      LOG_LEVEL: 'info',
      THROTTLE_TTL: 60_000,
      THROTTLE_LIMIT: 100,
      SWAGGER_ENABLED: false,
      REQUEST_TIMEOUT_MS: 30_000,
    });
    expect(env.JWT_ACCESS_SECRET).toBeUndefined();
  });

  it('coerces numbers, booleans and the CORS list', () => {
    const env = parseEnv({
      ...REQUIRED,
      NODE_ENV: 'development',
      PORT: '8080',
      SWAGGER_ENABLED: 'true',
      CORS_ORIGINS: 'http://localhost:3000, https://mrittikacateringservice.com ,',
    });
    expect(env.PORT).toBe(8080);
    expect(env.SWAGGER_ENABLED).toBe(true);
    expect(env.CORS_ORIGINS).toEqual([
      'http://localhost:3000',
      'https://mrittikacateringservice.com',
    ]);
  });

  it.each([
    ['false', false],
    ['1', 1],
    ['10.0.0.2, 127.0.0.1', '10.0.0.2, 127.0.0.1'],
    ['loopback', 'loopback'],
  ])('parses TRUST_PROXY=%s', (value, expected) => {
    expect(parseEnv({ ...REQUIRED, TRUST_PROXY: value }).TRUST_PROXY).toEqual(expected);
  });

  it('treats empty values as unset', () => {
    const env = parseEnv({ ...REQUIRED, JWT_ACCESS_SECRET: '', PORT: '' });
    expect(env.JWT_ACCESS_SECRET).toBeUndefined();
    expect(env.PORT).toBe(4000);
  });

  it('lists every missing or invalid key at once', () => {
    const problems = problemsOf({
      REDIS_URL: 'http://localhost:6379',
      PORT: 'abc',
      NODE_ENV: 'staging',
      CORS_ORIGINS: 'not-a-url',
    });
    expect(problems.map((problem) => problem.split(':')[0])).toEqual(
      expect.arrayContaining(['NODE_ENV', 'PORT', 'DATABASE_URL', 'REDIS_URL', 'CORS_ORIGINS.0']),
    );
  });

  it.each(['https://mrittikacateringservice.com/', 'https://example.com/admin'])(
    'rejects %s because it can never equal an Origin header',
    (origin) => {
      expect(problemsOf({ ...REQUIRED, NODE_ENV: 'development', CORS_ORIGINS: origin })).toEqual([
        'CORS_ORIGINS.0: must be a bare origin such as https://example.com (no path or trailing slash)',
      ]);
    },
  );

  it('refuses Swagger and plain-http origins in production', () => {
    expect(
      problemsOf({
        ...REQUIRED,
        NODE_ENV: 'production',
        SWAGGER_ENABLED: 'true',
        CORS_ORIGINS: 'https://mrittikacateringservice.com,http://localhost:3000',
      }),
    ).toEqual([
      'SWAGGER_ENABLED: must be false when NODE_ENV=production',
      'CORS_ORIGINS.1: must use https when NODE_ENV=production',
    ]);
  });

  it('validates optional auth keys only when they are present', () => {
    expect(
      problemsOf({ ...REQUIRED, JWT_ACCESS_SECRET: 'short', JWT_ACCESS_TTL: '15 minutes' }),
    ).toEqual([
      'JWT_ACCESS_SECRET: must be at least 32 characters',
      'JWT_ACCESS_TTL: expected a duration such as 15m or 7d',
    ]);
    expect(
      problemsOf({ ...REQUIRED, JWT_ACCESS_SECRET: 'x'.repeat(32), JWT_ACCESS_TTL: '15m' }),
    ).toEqual([]);
  });

  it('puts the full list in the error message', () => {
    expect(() => parseEnv({})).toThrow(
      /Invalid environment:\n {2}- DATABASE_URL: .+\n {2}- REDIS_URL: /,
    );
  });
});
