import type { Params } from 'nestjs-pino';

import { REQUEST_ID_HEADER } from '../common/middleware/request-id.middleware.js';
import type { AppConfig } from './app-config.js';

// Code masks phone numbers before logging (`to: 017****5678`); a raw `phone` field reaching a log is a
// mistake, so it is redacted rather than trusted. Headers are not serialised, but a library error may carry
// the request it made.
const SENSITIVE_KEYS = [
  'password',
  'passwordHash',
  'token',
  'tokenHash',
  'accessToken',
  'refreshToken',
  'secret',
  'apiKey',
  'embeddingApiKey',
  'langsmithApiKey',
  'otp',
  'codeHash',
  'phone',
  'contactPhone',
  'authorization',
  'cookie',
  '["set-cookie"]',
];

// pino matches exact paths; cover each key at the top level, one level down (e.g. body.password) and in a
// headers object one level down (err.headers.authorization).
const REDACTED_PATHS = SENSITIVE_KEYS.flatMap((key) =>
  key.startsWith('[') ? [`*${key}`, `*.headers${key}`] : [key, `*.${key}`, `*.headers.${key}`],
);

function healthPaths(prefix: string): ReadonlySet<string> {
  return new Set([`/${prefix}/v1/health`, `/${prefix}/v1/health/live`]);
}

export function loggerOptions(config: AppConfig): Params {
  const quiet = healthPaths(config.get('API_PREFIX'));
  return {
    pinoHttp: {
      level: config.get('LOG_LEVEL'),
      ...(config.isDevelopment && {
        transport: { target: 'pino-pretty', options: { singleLine: true } },
      }),
      // The request-id middleware runs first and has already normalised this header.
      genReqId: (req) => String(req.headers[REQUEST_ID_HEADER]),
      redact: { paths: REDACTED_PATHS, censor: '[redacted]' },
      serializers: {
        req: (req: { id: unknown; method: string; url: string; remoteAddress?: string }) => ({
          id: req.id,
          method: req.method,
          // Query strings carry search terms such as phone numbers and emails.
          url: req.url.split('?')[0],
          remoteAddress: req.remoteAddress,
        }),
        res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
      },
      // Container healthchecks hit these every few seconds.
      autoLogging: { ignore: (req) => quiet.has((req.url ?? '').split('?')[0] ?? '') },
    },
  };
}
