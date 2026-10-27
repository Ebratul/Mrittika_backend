import type { ServerResponse } from 'node:http';

import { type NestApplicationOptions, NotFoundException, VersioningType } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { SwaggerModule } from '@nestjs/swagger';
import compression from 'compression';
import type { RequestHandler } from 'express';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';

import { requestIdMiddleware } from './common/middleware/request-id.middleware.js';
import { AppConfig } from './config/app-config.js';
import { LOCAL_MEDIA_ROUTE } from './modules/media/local-storage.provider.js';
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

// Behind a proxy with TRUST_PROXY=false every client shares the proxy's IP, so per-IP limits (sign-in, OTP)
// apply to everyone at once. Said once, at the first forwarded request.
function warnOnUntrustedProxy(logger: Logger): RequestHandler {
  let warned = false;
  return (req, _res, next) => {
    if (!warned && req.headers['x-forwarded-for'] !== undefined) {
      warned = true;
      logger.warn(
        'X-Forwarded-For received but TRUST_PROXY=false: rate limits see the proxy address for every client',
        'AppSetup',
      );
    }
    next();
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
  if (config.get('TRUST_PROXY') === false) app.use(warnOnUntrustedProxy(app.get(Logger)));
  // Default CSP also covers Swagger UI: its scripts are files and it only inlines styles.
  app.use(helmet());
  if (config.get('STORAGE_DRIVER') === 'local') {
    // Only processed WebP variants are written there; no directory listings, long-lived caching. The
    // website runs on another origin, so these files opt out of helmet's same-origin resource policy.
    app.useStaticAssets(config.get('MEDIA_LOCAL_DIR'), {
      prefix: LOCAL_MEDIA_ROUTE,
      index: false,
      dotfiles: 'deny',
      immutable: true,
      maxAge: '365d',
      setHeaders: (res: ServerResponse) => {
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      },
    });
  }
  app.use(notFoundOutside(prefix));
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
