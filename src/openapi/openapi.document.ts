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
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Staff access token (audience staff, 15 min)',
      },
      'staff',
    )
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Customer access token (audience customer, 30 min)',
      },
      'customer',
    )
    .addCookieAuth(
      'mcs_rt',
      { type: 'apiKey', in: 'cookie', description: 'Staff refresh token (httpOnly)' },
      'mcs_rt',
    )
    .addCookieAuth(
      'mcs_crt',
      { type: 'apiKey', in: 'cookie', description: 'Customer refresh token (httpOnly)' },
      'mcs_crt',
    )
    .build();
  const document = SwaggerModule.createDocument(app, config);
  document.components = {
    ...document.components,
    schemas: { ...document.components?.schemas, ErrorResponse: errorResponseComponent() },
  };
  return document;
}
