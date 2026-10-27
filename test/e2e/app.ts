import type { Type } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';

import { AppModule } from '../../src/app.module.js';
import { APP_OPTIONS, configureApp } from '../../src/app.setup.js';
import { AppConfig } from '../../src/config/app-config.js';
import { parseEnv } from '../../src/config/env.schema.js';
import { RedisService } from '../../src/redis/redis.service.js';

export interface TestAppOptions {
  controllers?: Type[];
  env?: NodeJS.ProcessEnv;
  /** Providers replaced by fixed values, e.g. a manual clock or a capturing SMS provider. */
  overrides?: [token: unknown, value: unknown][];
}

export async function createTestApp(options: TestAppOptions = {}): Promise<NestExpressApplication> {
  let builder = Test.createTestingModule({
    imports: [AppModule],
    controllers: options.controllers ?? [],
  })
    .overrideProvider(AppConfig)
    .useValue(new AppConfig(parseEnv({ ...process.env, ...options.env })));
  for (const [token, value] of options.overrides ?? []) {
    builder = builder.overrideProvider(token).useValue(value);
  }
  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>(APP_OPTIONS);
  configureApp(app);
  await app.init();
  return app;
}

/** Clears rate-limit windows, login backoff and throttler counters, which are shared across test files. */
export async function resetRedis(app: NestExpressApplication): Promise<void> {
  await app.get(RedisService).client.flushdb();
}
