import { vi } from 'vitest';

import { AppConfig } from '../../src/config/app-config.js';
import { parseEnv } from '../../src/config/env.schema.js';

export function testConfig(overrides: NodeJS.ProcessEnv = {}): AppConfig {
  return new AppConfig(
    parseEnv({
      DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
      REDIS_URL: 'redis://localhost:6379',
      JWT_ACCESS_SECRET: 'unit-access-secret-0123456789abcdefghijklmnopqrstuvwxyz',
      OTP_PEPPER: 'unit-otp-pepper-0123456789abcdefghijklmnopqrstuvwxyz',
      ...overrides,
    }),
  );
}

export function stubLogger() {
  return { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() };
}
