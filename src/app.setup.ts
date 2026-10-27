import { type NestApplicationOptions, NotFoundException, VersioningType } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { SwaggerModule } from '@nestjs/swagger';
import compression from 'compression';
import type { RequestHandler } from 'express';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';

import { requestIdMiddleware } from './common/middleware/request-id.middleware.js';
import { AppConfig } from './config/app-config.js';
import { createOpenApiDocument } from './openapi/openapi.document.js';

const BODY_LIMIT = '1mb';

// Body parsing is registered in configureApp so the size limit applies everywhere the app is built.
export const APP_OPTIONS: NestApplicationOptions = { bodyParser: false, bufferLogs: true };

// Nest's own 404 handler only covers routes under the global prefix; this gives every other path the
// same error shape.
function notFoundOutside(prefix: string): RequestHandler {
  const root = `/${prefix}`;
  return (req, _res, next) => {
    if (req.path === root || req.path.startsWith(`${root}/`)) {
      next();
      return;
    }
    next(new NotFoundException(`Cannot ${req.method} ${req.path}`));
  };
}

export function configureApp(app: NestExpressApplication): void {
  const config = app.get(AppConfig);
  const prefix = config.get('API_PREFIX');
  const docsPath = `/${prefix}/docs`;
  const corsOrigins = config.get('CORS_ORIGINS');

  app.useLogger(app.get(Logger));
  // Off by default: X-Forwarded-For decides the client IP the rate limiter counts.
  app.set('trust proxy', config.get('TRUST_PROXY'));
  app.use(requestIdMiddleware);
  app.use(notFoundOutside(prefix));
  // Default CSP also covers Swagger UI: its scripts are files and it only inlines styles.
  app.use(helmet());
  app.enableCors({ origin: corsOrigins.length > 0 ? corsOrigins : false, credentials: true });
  app.use(compression());
  app.useBodyParser('json', { limit: BODY_LIMIT });
  app.setGlobalPrefix(prefix);
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.enableShutdownHooks();

  if (config.get('SWAGGER_ENABLED')) {
    SwaggerModule.setup(docsPath, app, () => createOpenApiDocument(app), {
      jsonDocumentUrl: `${docsPath}/openapi.json`,
    });
  }
}
