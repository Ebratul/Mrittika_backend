import { z } from 'zod';

import { normalizeBdPhone } from '../common/phone/bd-phone.js';

const secret = z.string().min(32, 'must be at least 32 characters');
const duration = z.string().regex(/^\d+[smhd]$/, 'expected a duration such as 15m or 7d');
const booleanFlag = z.enum(['true', 'false']).transform((value) => value === 'true');
const commaList = z.string().transform((value) =>
  value
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0),
);

// A browser sends `Origin: https://example.com`; anything with a path or trailing slash never matches.
const bareOrigin = z
  .url({ protocol: /^https?$/ })
  .refine((value) => URL.canParse(value) && new URL(value).origin === value, {
    error: 'must be a bare origin such as https://example.com (no path or trailing slash)',
  });

// Express `trust proxy`: false, a hop count, or a comma list of proxy addresses or subnets.
const trustProxy = z
  .string()
  .regex(
    /^(false|\d+|[0-9A-Za-z.:/, ]+)$/,
    'expected false, a hop count or a list of proxy addresses',
  )
  .transform((value): false | number | string => {
    if (value === 'false') return false;
    return /^\d+$/.test(value) ? Number(value) : value;
  });

export const BKASH_SANDBOX_URL = 'https://tokenized.sandbox.bka.sh/v1.2.0-beta';

const envSchema = z
  .object({
    // Unset means production, so a forgotten variable never switches on development behaviour.
    NODE_ENV: z.enum(['development', 'test', 'production']).default('production'),
    PORT: z.coerce.number().int().min(1).max(65_535).default(4000),
    API_PREFIX: z
      .string()
      .regex(/^[a-z0-9-]+$/, 'lowercase letters, digits and dashes only')
      .default('api'),
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/, error: 'must be a postgresql:// URL' }),
    REDIS_URL: z.url({ protocol: /^rediss?$/, error: 'must be a redis:// or rediss:// URL' }),
    CORS_ORIGINS: commaList.pipe(z.array(bareOrigin)).default([]),
    TRUST_PROXY: trustProxy.default(false),
    JWT_ACCESS_SECRET: secret,
    JWT_ACCESS_TTL: duration.default('15m'),
    CUSTOMER_ACCESS_TTL: duration.default('30m'),
    STAFF_REFRESH_TTL: duration.default('7d'),
    CUSTOMER_REFRESH_TTL: duration.default('30d'),
    // Empty means a host-only cookie for the API's own host.
    COOKIE_DOMAIN: z
      .string()
      .regex(/^\.?[a-z0-9.-]+$/, 'expected a domain such as mrittikacateringservice.com')
      .optional(),
    COOKIE_SECURE: booleanFlag.default(true),
    OTP_PEPPER: secret,
    OTP_TTL_SECONDS: z.coerce.number().int().min(60).max(900).default(300),
    // A number that signs in as a customer with DEMO_CUSTOMER_CODE instead of an SMS code, for demos; both are
    // refused in production.
    DEMO_CUSTOMER_PHONE: z
      .string()
      .transform((value, context) => {
        const phone = normalizeBdPhone(value);
        if (phone) return phone;
        context.addIssue({ code: 'custom', message: 'must be a Bangladeshi mobile number' });
        return z.NEVER;
      })
      .optional(),
    DEMO_CUSTOMER_CODE: z
      .string()
      .regex(/^\d{6}$/, 'must be 6 digits')
      .optional(),
    // Only the console provider exists until the SMS gateway is chosen; SmsModule refuses it in production.
    SMS_PROVIDER: z.enum(['console']).default('console'),
    // console logs emails (dev/test); none skips the email channel. Production refuses console.
    EMAIL_PROVIDER: z.enum(['console', 'none']).default('console'),
    // The website, for tracking links in messages; links are left out when unset.
    SITE_URL: z
      .url({ protocol: /^https?$/ })
      .transform((value) => value.replace(/\/+$/, ''))
      .optional(),
    // false runs the API without consuming queues (notifications, nightly accounts jobs); a worker process does.
    QUEUE_WORKERS: booleanFlag.default(true),
    // Invoices and kitchen tickets (ADR 0010). disabled answers 503 on PDF routes.
    PDF_RENDERER: z.enum(['chromium', 'disabled']).default('chromium'),
    // Chromium binary; empty uses the browser Playwright installed.
    CHROMIUM_PATH: z.string().min(1).optional(),
    // Media storage (ADR 0009). minio and s3 use the S3 API; local writes files and serves them at /media.
    STORAGE_DRIVER: z.enum(['minio', 's3', 'local']).default('minio'),
    S3_ENDPOINT: z.url({ protocol: /^https?$/ }).optional(),
    S3_REGION: z.string().min(1).default('us-east-1'),
    S3_BUCKET: z
      .string()
      .regex(/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/, 'a lowercase S3 bucket name')
      .default('mrittika-media'),
    S3_ACCESS_KEY: z.string().min(3).optional(),
    S3_SECRET_KEY: z.string().min(8).optional(),
    // Where browsers fetch images, e.g. http://localhost:9010/mrittika-media or a CDN in front of the bucket.
    MEDIA_PUBLIC_BASE_URL: z
      .url({ protocol: /^https?$/ })
      .transform((value) => value.replace(/\/+$/, ''))
      .optional(),
    MEDIA_LOCAL_DIR: z.string().min(1).default('.data/media'),
    // This API as browsers reach it; bKash sends the customer back to it. Development falls back to localhost.
    API_PUBLIC_URL: z
      .url({ protocol: /^https?$/ })
      .transform((value) => value.replace(/\/+$/, ''))
      .optional(),
    // bKash tokenized checkout (ADR 0012). All four credentials or none; the default address is bKash's sandbox.
    BKASH_BASE_URL: z
      .url({ protocol: /^https?$/ })
      .transform((value) => value.replace(/\/+$/, ''))
      .default(BKASH_SANDBOX_URL),
    BKASH_APP_KEY: z.string().min(1).optional(),
    BKASH_APP_SECRET: z.string().min(1).optional(),
    BKASH_USERNAME: z.string().min(1).optional(),
    BKASH_PASSWORD: z.string().min(1).optional(),
    // The chat assistant (Mrittika_rag_agent, ADR 0011). Without a URL the website shows no chat.
    CHATBOT_AGENT_URL: z
      .url({ protocol: /^https?$/ })
      .transform((value) => value.replace(/\/+$/, ''))
      .optional(),
    CHATBOT_AGENT_TOKEN: secret.optional(),
    // Seals API keys typed into the admin panel. Changing it makes the stored ones unreadable.
    SETTINGS_ENCRYPTION_KEY: secret.optional(),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    THROTTLE_TTL: z.coerce.number().int().positive().default(60_000),
    THROTTLE_LIMIT: z.coerce.number().int().positive().default(100),
    SWAGGER_ENABLED: booleanFlag.default(false),
    REQUEST_TIMEOUT_MS: z.coerce.number().int().positive().default(30_000),
  })
  .superRefine((env, context) => {
    const bkash = [
      env.BKASH_APP_KEY,
      env.BKASH_APP_SECRET,
      env.BKASH_USERNAME,
      env.BKASH_PASSWORD,
    ].filter(Boolean).length;
    const bkashProblems: [string, string, boolean][] = [
      ['BKASH_APP_KEY', 'set all four BKASH_ credentials or none', bkash > 0 && bkash < 4],
      ['SITE_URL', 'is required with bKash payments', bkash > 0 && !env.SITE_URL],
      [
        'API_PUBLIC_URL',
        'must be an https URL for bKash payments when NODE_ENV=production',
        bkash > 0 &&
          env.NODE_ENV === 'production' &&
          env.API_PUBLIC_URL?.startsWith('https://') !== true,
      ],
      [
        // Sandbox money is not money: an order would be marked paid for nothing.
        'BKASH_BASE_URL',
        'must not be the sandbox when NODE_ENV=production',
        bkash > 0 && env.NODE_ENV === 'production' && env.BKASH_BASE_URL.includes('sandbox'),
      ],
    ];
    for (const [key, message, wrong] of bkashProblems)
      if (wrong) context.addIssue({ code: 'custom', path: [key], message });
    if (env.CHATBOT_AGENT_URL && !env.CHATBOT_AGENT_TOKEN) {
      context.addIssue({
        code: 'custom',
        path: ['CHATBOT_AGENT_TOKEN'],
        message: 'is required with CHATBOT_AGENT_URL',
      });
    }
    if (env.NODE_ENV !== 'production') return;
    for (const key of ['DEMO_CUSTOMER_PHONE', 'DEMO_CUSTOMER_CODE'] as const) {
      if (env[key]) {
        context.addIssue({
          code: 'custom',
          path: [key],
          message: 'must be empty when NODE_ENV=production',
        });
      }
    }
    if (env.SWAGGER_ENABLED) {
      context.addIssue({
        code: 'custom',
        path: ['SWAGGER_ENABLED'],
        message: 'must be false when NODE_ENV=production',
      });
    }
    for (const key of ['MEDIA_PUBLIC_BASE_URL', 'SITE_URL'] as const) {
      if (env[key] && !env[key].startsWith('https://')) {
        context.addIssue({
          code: 'custom',
          path: [key],
          message: 'must use https when NODE_ENV=production',
        });
      }
    }
    if (!env.COOKIE_SECURE) {
      context.addIssue({
        code: 'custom',
        path: ['COOKIE_SECURE'],
        message: 'must be true when NODE_ENV=production',
      });
    }
    env.CORS_ORIGINS.forEach((origin, index) => {
      if (!origin.startsWith('https://')) {
        context.addIssue({
          code: 'custom',
          path: ['CORS_ORIGINS', index],
          message: 'must use https when NODE_ENV=production',
        });
      }
    });
  });

export type Env = z.infer<typeof envSchema>;

export class EnvValidationError extends Error {
  constructor(readonly problems: readonly string[]) {
    super(`Invalid environment:\n${problems.map((problem) => `  - ${problem}`).join('\n')}`);
    this.name = 'EnvValidationError';
  }
}

export function parseEnv(source: NodeJS.ProcessEnv): Env {
  // `KEY=` in an .env file means "not set", not "set to an empty string".
  const present = Object.fromEntries(Object.entries(source).filter(([, value]) => value !== ''));
  const result = envSchema.safeParse(present);
  if (result.success) return result.data;
  throw new EnvValidationError(
    result.error.issues.map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`),
  );
}
