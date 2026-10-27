import type { CallHandler, ExecutionContext } from '@nestjs/common';
import { lastValueFrom, NEVER, of, throwError } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { AppConfig } from '../../config/app-config.js';
import { parseEnv } from '../../config/env.schema.js';
import { AppError } from '../errors/app-error.js';
import { ErrorCode } from '../errors/error-code.js';
import { TimeoutInterceptor } from './timeout.interceptor.js';

const config = new AppConfig(
  parseEnv({
    DATABASE_URL: 'postgresql://localhost/db',
    REDIS_URL: 'redis://localhost',
    REQUEST_TIMEOUT_MS: '20',
  }),
);
const context = {} as ExecutionContext;
const interceptor = new TimeoutInterceptor(config);

describe('TimeoutInterceptor', () => {
  it('passes fast responses through', async () => {
    const next: CallHandler = { handle: () => of('done') };
    await expect(lastValueFrom(interceptor.intercept(context, next))).resolves.toBe('done');
  });

  it('turns a slow handler into REQUEST_TIMEOUT', async () => {
    const next: CallHandler = { handle: () => NEVER };
    const error = await lastValueFrom(interceptor.intercept(context, next)).catch(
      (caught: unknown) => caught,
    );
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).code).toBe(ErrorCode.REQUEST_TIMEOUT);
    expect((error as AppError).getStatus()).toBe(408);
  });

  it('rethrows other errors unchanged', async () => {
    const original = new Error('boom');
    const next: CallHandler = { handle: () => throwError(() => original) };
    await expect(lastValueFrom(interceptor.intercept(context, next))).rejects.toBe(original);
  });
});
