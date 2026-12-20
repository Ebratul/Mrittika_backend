# Architecture

How a request moves through the API, what every response looks like, and where each concern lives. Written in
Phase 2; later phases add modules, not new layers.

## Module layout

```
src/
├── main.ts                 create the app, configureApp(), listen
├── app.module.ts           wires modules and the global guard, pipe, filter and interceptors
├── app.setup.ts            configureApp(): Express-level setup shared by main.ts, e2e tests and the OpenAPI export
├── config/                 env.schema.ts (Zod), AppConfig (typed access), ConfigModule (global), logger options
├── prisma/                 PrismaModule (global), PrismaService = PrismaClient with the pg adapter; .db = soft-delete client
├── redis/                  RedisModule (global), RedisService = one ioredis client
├── openapi/                document builder used by Swagger UI and scripts/export-openapi.ts
├── common/
│   ├── errors/             ErrorCode, AppError, ErrorResponse schema
│   ├── filters/            AllExceptionsFilter
│   ├── interceptors/       TimeoutInterceptor, PaginatedEnvelopeInterceptor
│   ├── pipes/              validation pipe (Nest StandardSchemaValidationPipe + our error format)
│   ├── decorators/         @Public(), @ApiPaginated()
│   ├── dto/                paginationQuerySchema, Paginated<T>, shared field schemas
│   ├── cache/              @PublicCache(), cache tags and their Redis versions
│   ├── i18n/, slug/        locale picking, Bangla digits, Bangla → Latin slugs
│   └── middleware/         request id
├── modules/
│   ├── health/             /health and /health/live
│   ├── auth/, users/, customers/, audit/      Phase 4
│   ├── catalog/, menus/, content/, delivery/  Phase 5 public and admin routes
│   ├── orders/             checkout, pricing, state machine, payments, tracking, kitchen and rider routes
│   ├── bookings/           event booking requests, quotes, confirmation into an order
│   ├── notifications/      outbox + BullMQ queue and in-process worker, bn/en templates, SMS / email
│   ├── documents/          invoice and kitchen ticket PDFs through headless Chromium (ADR 0010)
│   ├── inventory/, purchases/, expenses/  stock movements and statement, suppliers and creditor ledger, expenses
│   ├── reports/            cash book, daily accounts, stock sheet (JSON, xlsx, PDF), P&L, dashboard
│   ├── jobs/               nightly accounts jobs (stock snapshot, recurring expenses) on BullMQ
│   └── media/              StorageProvider (MinIO / S3 / local disk), uploads and WebP variants (ADR 0009)
└── generated/prisma/       Prisma client, generated on install (gitignored)
```

Domain modules from Phase 4 on live in `src/modules/<domain>/`, and their files carry the singular domain name:

| File                 | Holds                                                           |
| -------------------- | --------------------------------------------------------------- |
| `user.module.ts`     | Wiring: imports, controllers, providers                         |
| `user.controller.ts` | Routes (Nest has no separate router file); thin, calls services |
| `user.service.ts`    | Business logic and database access                              |
| `user.interface.ts`  | Exported types and interfaces of the module                     |
| `user.schemas.ts`    | Zod schemas the types are inferred from                         |

A module with several areas adds files such as `admin-orders.controller.ts` or `payments.service.ts`. Types that depend
on a constant private to a file stay beside that constant.
`PrismaService`, `RedisService` and `AppConfig` are global and injected where needed.

## Request lifecycle

```
Express:  request-id → 404 outside the prefix → helmet → CORS → compression → JSON body (1 MB) → pino-http
Nest:     ThrottlerGuard → (Phase 4: auth and role guards) → validation pipe → controller → service
          ← TimeoutInterceptor ← PaginatedEnvelopeInterceptor
Errors:   any throw → AllExceptionsFilter → ErrorResponse
```

| Step               | What it does                                                                                                                                                                                                        | File                                                    |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| Request id         | Keeps a valid `x-request-id` (≤128 chars of `[A-Za-z0-9._-]`), otherwise generates a UUID. Echoed in the response header, logged as `reqId`, returned in error bodies                                               | `common/middleware/request-id.middleware.ts`            |
| Outside the prefix | Any path not under `/<API_PREFIX>` gets 404 `NOT_FOUND` in the standard shape (Nest's own handler covers only the prefix)                                                                                           | `app.setup.ts`                                          |
| helmet             | Security headers and a strict CSP (`default-src 'self'`). Swagger UI fits it: scripts are files, only styles are inline                                                                                             | `app.setup.ts`                                          |
| CORS               | Allowlist from `CORS_ORIGINS`, credentials enabled; unknown origins get no CORS headers                                                                                                                             | `app.setup.ts`                                          |
| Body parser        | JSON only, 1 MB limit; larger bodies get 413 `PAYLOAD_TOO_LARGE`, malformed JSON 400 `BAD_REQUEST`. These rejections happen before the access logger, so the filter logs them at warn                               | `app.setup.ts`                                          |
| Throttler          | `THROTTLE_LIMIT` requests per `THROTTLE_TTL` ms per client IP (in memory until Phase 4 moves it to Redis). `/health/live` skips it; `/health` does not, because it touches the database                             | `app.module.ts`                                         |
| Trust proxy        | `TRUST_PROXY` (default `false`): the client IP, and so the rate-limit key, comes from the socket unless a proxy is trusted. Behind Nginx on the same host use `1` or `loopback`; never trust more hops than you run | `app.setup.ts`                                          |
| Validation         | Zod schemas on parameters: `@Body({ schema })`, `@Query({ schema })`, `@Param('id', { schema })`. Failures become `VALIDATION_FAILED`                                                                               | `common/pipes/validation.pipe.ts`                       |
| Timeout            | Handlers slower than `REQUEST_TIMEOUT_MS` fail with 408 `REQUEST_TIMEOUT`                                                                                                                                           | `common/interceptors/timeout.interceptor.ts`            |
| Envelope           | A handler returning `Paginated<T>` is sent as `{data, meta}`; anything else unchanged                                                                                                                               | `common/interceptors/paginated-envelope.interceptor.ts` |

Routes are `/<API_PREFIX>/v<version>/...`, default `/api/v1/...` (URI versioning, default version 1).

## Responses

Single resources are returned as they are. Lists:

```json
{ "data": [], "meta": { "page": 1, "pageSize": 12, "total": 0, "totalPages": 0 } }
```

`paginationQuerySchema`: `page` ≥ 1 (default 1), `pageSize` one of 9, 12, 18, 24, 50 (default 12).

Every error, from any layer:

```json
{
  "statusCode": 400,
  "code": "VALIDATION_FAILED",
  "message": "Request validation failed",
  "details": [{ "path": "pageSize", "message": "Invalid option: expected one of 9|12|18|24|50" }],
  "requestId": "3f0c2a1e-9b7d-4c55-8a51-0f6a4d9e2b11",
  "timestamp": "2026-10-27T09:30:00.000Z"
}
```

`details` is present only when there is something useful in it. The schema is published as the `ErrorResponse`
component in `docs/api/openapi.json`.

## Error codes

| Code                  | Status | Raised by                                                                                                                       |
| --------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------- |
| `VALIDATION_FAILED`   | 400    | Schema validation; `details` lists `{path, message}` per field                                                                  |
| `BAD_REQUEST`         | 400    | Malformed JSON, other 4xx without a specific code                                                                               |
| `UNAUTHORIZED`        | 401    | Auth guard (Phase 4)                                                                                                            |
| `FORBIDDEN`           | 403    | Role guard (Phase 4)                                                                                                            |
| `NOT_FOUND`           | 404    | Unknown route, Prisma `P2025`, `AppError`                                                                                       |
| `REQUEST_TIMEOUT`     | 408    | TimeoutInterceptor                                                                                                              |
| `CONFLICT`            | 409    | Prisma `P2002` (unique constraint), illegal state transitions (Phase 6)                                                         |
| `PAYLOAD_TOO_LARGE`   | 413    | Body parser                                                                                                                     |
| `TOO_MANY_REQUESTS`   | 429    | Throttler                                                                                                                       |
| `SERVICE_UNAVAILABLE` | 503    | Health check with a dependency down; `details` holds the check results                                                          |
| `INTERNAL_ERROR`      | 500    | Anything else. Logged with its stack; the response never contains the stack, and only development responses contain the message |

Domain code throws `new AppError(ErrorCode.X, message, HttpStatus.Y, details?)`. Nest's own `HttpException`s
keep their status, and the filter derives the code from it.

## Health

| Route                     | Checks                                                         | Use                                       |
| ------------------------- | -------------------------------------------------------------- | ----------------------------------------- |
| `GET /api/v1/health`      | database `SELECT 1`, Redis `PING` (1 s timeout), heap < 512 MB | Readiness, monitoring; 200 or 503         |
| `GET /api/v1/health/live` | none                                                           | Container liveness (Docker `HEALTHCHECK`) |

A failing check reports `"message": "unreachable"`; the cause, which can include hosts and ports, goes to the log
only. Database connections time out after 2 s, so an outage answers quickly instead of hanging.

## Logging

nestjs-pino writes JSON lines (one per request, plus application logs). With `NODE_ENV=development` they are
pretty-printed. Each request log carries `reqId`, method, url, remote address and status code. Headers are not
logged. The keys `password`, `token`, `accessToken`, `refreshToken`, `secret` and `otp` are redacted at the top
level of a logged object and one level down (`body.password`), not deeper. URLs are logged with their query
string, so Phase 4+ must not put secrets or phone numbers in query parameters.
Requests to exactly `/<prefix>/v1/health` and `/<prefix>/v1/health/live` are not logged, because monitoring
and the container healthcheck call them constantly. Prisma queries are
logged at debug level in development only.

## Configuration

`src/config/env.schema.ts` is the list of variables; `.env.example` documents each one. The environment is parsed
once at startup. Every missing or invalid key is listed in one error and the process exits with code 1. An empty
value (`KEY=`) counts as unset. `NODE_ENV` defaults to `production` when unset. In production the schema
rejects `SWAGGER_ENABLED=true` and non-https CORS origins; CORS entries must be bare origins everywhere. Media storage keys are optional in development (uploads answer 503) and
required in production, where the media module refuses to start without them. Likewise production refuses
the console SMS and email providers. Code reads values through `AppConfig.get('KEY')`, typed from the schema.

## OpenAPI

`createOpenApiDocument()` builds the document from controllers and Zod schemas. Swagger UI serves it at
`/api/docs` when `SWAGGER_ENABLED=true`. `pnpm openapi:export` compiles the app and writes
`docs/api/openapi.json` with sorted keys, without connecting to the database. CI fails if the committed file
differs from a fresh export (ADR 0002).

## Containers

The `Dockerfile` has three stages (deps → build → runtime) on `node:24.22.1-trixie-slim`. The runtime stage holds
production dependencies only, runs as user `node`, and checks `/api/v1/health/live` every 30 s. The entrypoint
runs `prisma migrate deploy` and then the app. `docker-compose.yml` runs postgres:16-alpine, redis:7-alpine, MinIO
(image storage, `miniodata` volume) and the API; `docker-compose.override.yml` adds the MinIO console for development. Every port is published on 127.0.0.1 only (published ports bypass host firewalls); host ports come
from `POSTGRES_PORT`, `REDIS_PORT`, `MINIO_PORT`, `MINIO_CONSOLE_PORT` and `PORT`. `POSTGRES_PASSWORD` and `REDIS_PASSWORD` are required, and Redis
runs with `--requirepass`. Inside compose the API always runs with `NODE_ENV=production`, Swagger off and no CORS origins (the browser
uses `pnpm dev`; deployment sets https origins in Phase 15).
