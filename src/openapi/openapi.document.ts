import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { INestApplication } from '@nestjs/common';
import {
  DocumentBuilder,
  type OpenAPIObject,
  type SchemaObject,
  SwaggerModule,
} from '@nestjs/swagger';
import { z } from 'zod';

import { errorResponseSchema } from '../common/errors/error-response.js';

const REFRESH_COOKIE = 'refresh_token';

function packageVersion(): string {
  const manifest: unknown = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8'));
  return z.object({ version: z.string() }).parse(manifest).version;
}

function errorResponseComponent(): SchemaObject {
  const { $schema: _dialect, ...schema } = z.toJSONSchema(errorResponseSchema, {
    target: 'openapi-3.0',
  });
  return schema as SchemaObject;
}

export function createOpenApiDocument(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle('Mrittika Catering API')
    .setDescription(
      'Catalogue, ordering and admin API for mrittikacateringservice.com. Every error uses the ErrorResponse shape.',
    )
    .setVersion(packageVersion())
    .addBearerAuth()
    .addCookieAuth(REFRESH_COOKIE)
    .build();
  const document = SwaggerModule.createDocument(app, config);
  document.components = {
    ...document.components,
    schemas: { ...document.components?.schemas, ErrorResponse: errorResponseComponent() },
  };
  return document;
}
