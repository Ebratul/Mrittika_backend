import { describe, expect, it } from 'vitest';

import { EnvValidationError, parseEnv } from './env.schema.js';

const REQUIRED = {
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
  REDIS_URL: 'redis://localhost:6379',
  JWT_ACCESS_SECRET: 'a'.repeat(32),
  OTP_PEPPER: 'p'.repeat(32),
};

const DEVELOPMENT = { ...REQUIRED, NODE_ENV: 'development' };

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
  it('defaults to production', () => {
    expect(parseEnv(REQUIRED).NODE_ENV).toBe('production');
  });

  it('applies safe defaults when only the required keys are set', () => {
    const env = parseEnv(DEVELOPMENT);
    expect(env).toMatchObject({
      NODE_ENV: 'development',
      PORT: 4000,
      API_PREFIX: 'api',
      CORS_ORIGINS: [],
      TRUST_PROXY: false,
      LOG_LEVEL: 'info',
      THROTTLE_TTL: 60_000,
      THROTTLE_LIMIT: 100,
      SWAGGER_ENABLED: false,
      REQUEST_TIMEOUT_MS: 30_000,
      JWT_ACCESS_TTL: '15m',
      CUSTOMER_ACCESS_TTL: '30m',
      STAFF_REFRESH_TTL: '7d',
      CUSTOMER_REFRESH_TTL: '30d',
      COOKIE_SECURE: true,
      OTP_TTL_SECONDS: 300,
      SMS_PROVIDER: 'console',
    });
    expect(env.COOKIE_DOMAIN).toBeUndefined();
  });

  it('coerces numbers, booleans and the CORS list', () => {
    const env = parseEnv({
      ...DEVELOPMENT,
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
    expect(parseEnv({ ...DEVELOPMENT, TRUST_PROXY: value }).TRUST_PROXY).toEqual(expected);
  });

  it('treats empty values as unset', () => {
    const env = parseEnv({ ...DEVELOPMENT, COOKIE_DOMAIN: '', PORT: '' });
    expect(env.COOKIE_DOMAIN).toBeUndefined();
    expect(env.PORT).toBe(4000);
    expect(problemsOf({ ...DEVELOPMENT, OTP_PEPPER: '' })).toEqual([
      'OTP_PEPPER: Invalid input: expected string, received undefined',
    ]);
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
      expect(problemsOf({ ...DEVELOPMENT, CORS_ORIGINS: origin })).toEqual([
        'CORS_ORIGINS.0: must be a bare origin such as https://example.com (no path or trailing slash)',
      ]);
    },
  );

  it('refuses Swagger, insecure cookies and plain-http origins in production', () => {
    expect(
      problemsOf({
        ...REQUIRED,
        NODE_ENV: 'production',
        SWAGGER_ENABLED: 'true',
        COOKIE_SECURE: 'false',
        CORS_ORIGINS: 'https://mrittikacateringservice.com,http://localhost:3000',
      }),
    ).toEqual([
      'SWAGGER_ENABLED: must be false when NODE_ENV=production',
      'COOKIE_SECURE: must be true when NODE_ENV=production',
      'CORS_ORIGINS.1: must use https when NODE_ENV=production',
    ]);
  });

  it('validates auth secrets, durations, the cookie domain and the OTP lifetime', () => {
    expect(
      problemsOf({
        ...DEVELOPMENT,
        JWT_ACCESS_SECRET: 'short',
        STAFF_REFRESH_TTL: '7 days',
        COOKIE_DOMAIN: 'https://mrittika.com',
        OTP_TTL_SECONDS: '30',
        SMS_PROVIDER: 'twilio',
      }).map((problem) => problem.split(':')[0]),
    ).toEqual([
      'JWT_ACCESS_SECRET',
      'STAFF_REFRESH_TTL',
      'COOKIE_DOMAIN',
      'OTP_TTL_SECONDS',
      'SMS_PROVIDER',
    ]);
  });

  it('normalises the demo customer number, and refuses it in production', () => {
    expect(
      parseEnv({ ...DEVELOPMENT, DEMO_CUSTOMER_PHONE: '+880 1516-509402' }).DEMO_CUSTOMER_PHONE,
    ).toBe('01516509402');
    expect(parseEnv(DEVELOPMENT).DEMO_CUSTOMER_PHONE).toBeUndefined();
    expect(problemsOf({ ...DEVELOPMENT, DEMO_CUSTOMER_PHONE: '12345' })).toEqual([
      'DEMO_CUSTOMER_PHONE: must be a Bangladeshi mobile number',
    ]);
    expect(
      problemsOf({ ...REQUIRED, NODE_ENV: 'production', DEMO_CUSTOMER_PHONE: '01516509402' }),
    ).toContain('DEMO_CUSTOMER_PHONE: must be empty when NODE_ENV=production');
  });

  it('accepts a 6-digit demo code, and refuses it in production', () => {
    expect(parseEnv({ ...DEVELOPMENT, DEMO_CUSTOMER_CODE: '123456' }).DEMO_CUSTOMER_CODE).toBe(
      '123456',
    );
    expect(problemsOf({ ...DEVELOPMENT, DEMO_CUSTOMER_CODE: '12345678' })).toEqual([
      'DEMO_CUSTOMER_CODE: must be 6 digits',
    ]);
    expect(
      problemsOf({ ...REQUIRED, NODE_ENV: 'production', DEMO_CUSTOMER_CODE: '123456' }),
    ).toContain('DEMO_CUSTOMER_CODE: must be empty when NODE_ENV=production');
  });

  it('puts the full list in the error message', () => {
    expect(() => parseEnv({})).toThrow(
      /Invalid environment:\n {2}- DATABASE_URL: .+\n {2}- REDIS_URL: /,
    );
  });

  describe('bKash', () => {
    const bkash = {
      BKASH_APP_KEY: 'k',
      BKASH_APP_SECRET: 's',
      BKASH_USERNAME: 'u',
      BKASH_PASSWORD: 'p',
    };

    it('needs all credentials and the website address', () => {
      expect(problemsOf({ ...DEVELOPMENT, SITE_URL: 'http://localhost:3000', ...bkash })).toEqual(
        [],
      );
      expect(problemsOf({ ...DEVELOPMENT, BKASH_APP_KEY: 'k' })).toEqual([
        expect.stringMatching(/^BKASH_APP_KEY/),
        expect.stringMatching(/^SITE_URL/),
      ]);
    });

    it('refuses the sandbox in production', () => {
      const live = {
        ...REQUIRED,
        ...bkash,
        SITE_URL: 'https://example.com',
        API_PUBLIC_URL: 'https://api.example.com',
      };
      expect(problemsOf(live)).toEqual([expect.stringMatching(/^BKASH_BASE_URL/)]);
      expect(problemsOf({ ...live, BKASH_BASE_URL: 'https://live.example/v1.2.0-beta' })).toEqual(
        [],
      );
    });
  });
});
