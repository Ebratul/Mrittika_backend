import { writeFileSync } from 'node:fs';

import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';

import { AppModule } from '../src/app.module.js';
import { APP_OPTIONS, configureApp } from '../src/app.setup.js';
import { createOpenApiDocument } from '../src/openapi/openapi.document.js';

const OUTPUT = 'docs/api/openapi.json';

// The document is built without connecting anywhere; these only satisfy env validation.
process.env.DATABASE_URL ??= 'postgresql://openapi:openapi@localhost:5432/openapi';
process.env.REDIS_URL ??= 'redis://localhost:6379';
process.env.JWT_ACCESS_SECRET ??= 'openapi-export-only-0123456789abcdefghijklmnop';
process.env.OTP_PEPPER ??= 'openapi-export-only-0123456789abcdefghijklmnop';
process.env.NODE_ENV = 'test';
process.env.API_PREFIX = 'api';
process.env.LOG_LEVEL = 'silent';
process.env.SWAGGER_ENABLED = 'false';

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([key, nested]) => [key, sortKeys(nested)]),
    );
  }
  return value;
}

const app = await NestFactory.create<NestExpressApplication>(AppModule, {
  ...APP_OPTIONS,
  logger: false,
});
configureApp(app);
const document = sortKeys(createOpenApiDocument(app));
writeFileSync(OUTPUT, `${JSON.stringify(document, null, 2)}\n`);
await app.close();
console.log(`openapi:export wrote ${OUTPUT}`);
