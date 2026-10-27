# Phase 2 — Backend foundation

- Status: approved 2026-10-27, implemented on `feat/phase-02-backend-foundation`
- Repo: Mrittika_backend only

## Context

Phase 1 is merged (`46fbfc2` on main, clean). Phase 2 turns the docs-only backend repo into a running NestJS
API: validated config, Prisma and Redis connections, a uniform error format, logging with request ids,
throttling, health checks, Swagger with a committed `openapi.json`, Docker, real tests and real CI. There are no
business models yet (Phase 3). Work stays inside `/storage/Mrittika/Mrittika_backend` on
`feat/phase-02-backend-foundation`.

## What research changed (decided with you)

| Finding (verified)                                                                                                                                                              | Decision                                                                                                                                                                                                                                              |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Nest 12 packages are ESM-only (`"type":"module"`); the Nest CLI 12 scaffold is ESM + `nodenext` + **Vitest**. Scaffold run in scratch: unit + e2e with DI pass, `nest build` OK | **Vitest 5.0.5** instead of Jest. Project becomes `"type": "module"`                                                                                                                                                                                  |
| nestjs-zod 5.5.0 peers `@nestjs/common ^10\|\|^11`, `@nestjs/swagger ≤11`; Nest 12 issue #471 still open                                                                        | **No nestjs-zod.** Nest 12's built-in `StandardSchemaValidationPipe` + `@Body({ schema })`/`@Query({ schema })` with Zod 4; swagger 12 converts Standard Schema natively. Verified: zod 4.6.7 exposes `~standard.validate` and `~standard.jsonSchema` |
| Prisma 7: URL lives in `prisma.config.ts`, generator `prisma-client` needs `output`, runtime needs driver adapter `@prisma/adapter-pg` + `pg`                                   | Follow it. **Never run `prisma init`**: it also writes `.claude/skills/prisma-*`, `.agents/`, `.windsurf/`, `skills-lock.json`                                                                                                                        |
| npm `prisma@latest` is still 8.0.0-rc.27                                                                                                                                        | Stay on 7.10.1 (ADR unchanged)                                                                                                                                                                                                                        |
| Nest CLI 12 scaffold lints with oxlint                                                                                                                                          | Keep **ESLint** as you asked (typescript-eslint strict-type-checked)                                                                                                                                                                                  |
| `@nestjs/config` adds little over one zod parse                                                                                                                                 | Own small `ConfigModule` exposing a typed `AppConfig`; `@nestjs/config` removed from ADR                                                                                                                                                              |

## Versions (checked live today; ADR 0001 updated with these and the reasons above)

Runtime: @nestjs/core, common, platform-express, testing 12.2.0 · @nestjs/swagger 12.0.4 · @nestjs/throttler 6.7.1 ·
@nestjs/terminus 12.1.0 · nestjs-pino 5.3.1 · pino 10.4.0 · pino-http 11.0.0 · prisma, @prisma/client,
@prisma/adapter-pg 7.10.1 · pg 8.23.1 · ioredis 6.0.0 · zod 4.6.7 · helmet 8.3.0 · compression 1.8.2 ·
reflect-metadata 0.2.2 · rxjs 7.8.2.
Dev: @nestjs/cli, schematics 12.0.10 · typescript 6.0.3 · vitest + @vitest/coverage-v8 5.0.5 · vite 8.3.5 ·
testcontainers, @testcontainers/postgresql, @testcontainers/redis 12.2.1 · supertest 7.3.1 · pino-pretty 13.2.0 ·
eslint 10.13.0, @eslint/js 10.0.1, typescript-eslint 8.72.1, eslint-config-prettier 10.1.8, globals 17.13.0,
eslint-plugin-simple-import-sort 14.0.0 · @types/node 24.19.2 (matches Node 24), @types/pg, @types/express,
@types/compression, @types/supertest (exact versions checked at install). Peers checked: all accept Nest 12 /
TS 6 / ESLint 10. `prisma` moves to `dependencies` because the container runs `prisma migrate deploy`.

## Files

Created:

```
src/main.ts                     bootstrap only: create app, configureApp, listen
src/app.module.ts
src/app.setup.ts                configureApp(app): prefix, versioning, helmet, CORS, compression, body limit,
                                trust proxy, shutdown hooks, request-id, global pipe/filter/interceptors, Swagger.
                                Shared by main.ts, e2e tests and the OpenAPI export so they cannot drift
src/config/{env.schema.ts, app-config.ts, config.module.ts}
src/prisma/{prisma.module.ts, prisma.service.ts}     adapter-pg, connect on init, disconnect on shutdown,
                                                     query logs via pino in development only
src/redis/{redis.module.ts, redis.service.ts}        one ioredis client, lazyConnect, quit on shutdown, ping()
src/common/errors/{error-code.ts, app-error.ts}
src/common/filters/all-exceptions.filter.ts
src/common/interceptors/{paginated-envelope.interceptor.ts, timeout.interceptor.ts}
src/common/pipes/validation.pipe.ts                  StandardSchemaValidationPipe + exceptionFactory
src/common/decorators/{public.decorator.ts, api-paginated.decorator.ts}
src/common/dto/{pagination-query.dto.ts, paginated.ts}
src/common/middleware/request-id.middleware.ts
src/modules/health/{health.module.ts, health.controller.ts, prisma.health.ts, redis.health.ts}
src/**/*.spec.ts                env schema, exception filter, pagination DTO, envelope interceptor, request id
src/generated/prisma/           generated, gitignored
prisma/schema.prisma            generator + datasource only
prisma/seed.ts                  logs "no seed yet"
prisma.config.ts
scripts/export-openapi.ts
test/e2e/health.e2e-spec.ts, test/setup/{global-setup.ts, env.ts}
vitest.config.ts, vitest.e2e.config.ts
tsconfig.json, tsconfig.build.json, nest-cli.json    from the scaffold, tightened
Dockerfile, docker/entrypoint.sh, .dockerignore, docker-compose.yml
.env.test
docs/architecture.md, docs/api/openapi.json, docs/phases/phase-02.md
```

Modified, by merging rather than replacing: `package.json` (type module, scripts, deps), `eslint.config.mjs`,
`.lintstagedrc.json`, `.gitignore` (`!.env.test`, `src/generated/`), `.env.example`,
`.github/workflows/ci.yml`, `README.md`, `CHANGELOG.md`, `docs/adr/0001-stack.md`, `docs/PROGRESS.md`. I'll also make
targeted edits to `CLAUDE.md` (stack line, testing, commands) and to `.claude/agents/{api-tester,nest-architect}.md`,
changing Jest→Vitest and nestjs-zod→native. Those edits are needed because the decisions changed; nothing else in
the Phase 1 files is touched. `codeql.yml` is untouched.

The scaffold is generated in scratch (`pnpm dlx @nestjs/cli@12.0.10 new tmp-api --package-manager pnpm --skip-git
--strict`). Only `tsconfig*.json` and `nest-cli.json` come over. The sample controller, service and spec are not copied.

## Key behaviour

- **Env** (zod, parsed once, exits with one line per bad key): NODE_ENV (development|test|production),
  PORT=4000, API_PREFIX=api, DATABASE_URL, REDIS_URL, CORS_ORIGINS (comma list), JWT_* (optional, but secrets
  must be ≥32 chars when set), CLOUDINARY_* (optional), LOG_LEVEL=info, THROTTLE_TTL=60000 (ms),
  THROTTLE_LIMIT=100, SWAGGER_ENABLED=false, REQUEST_TIMEOUT_MS=30000. Phase 1 keys (mail, SMS, super admin)
  stay in `.env.example` and are validated in their own phases.
- **Error shape** for every failure: `{statusCode, code, message, details, requestId, timestamp}`.
  - Schema issues map to VALIDATION_FAILED, with `details: [{path, message}]`.
  - Prisma P2002 maps to CONFLICT and P2025 to NOT_FOUND.
  - An HttpException keeps its status, with `code` derived from it (a 404 route becomes NOT_FOUND, terminus' 503
    becomes SERVICE_UNAVAILABLE with the check results in `details`).
  - Anything else becomes INTERNAL_ERROR. It is logged with its stack; the response carries no stack, and outside
    development it carries no message either.
- **Request id**: `x-request-id` is accepted if it is ≤128 chars and matches `[A-Za-z0-9._-]`, otherwise a
  `randomUUID()` is used. It is echoed in the response header and used as the pino `reqId`. Redacted from logs:
  authorization, cookie, set-cookie, `*.password`, `*.token`, `*.secret`.
- **Lists**: services return `Paginated<T>`; the interceptor turns it into
  `{data, meta:{page, pageSize, total, totalPages}}`. Single resources pass through unchanged. `PaginationQuery`:
  page ≥1 (default 1), pageSize ∈ {9, 12, 18, 24, 50} (default 12).
- **Health**: `GET /api/v1/health` reports database (`SELECT 1`), redis (`PING`) and memory heap, with
  200 or 503. `/api/v1/health/live` has no dependencies. Both are marked `@Public()` and `@SkipThrottle()`.
- **Swagger** at `/api/docs` only when SWAGGER_ENABLED=true. Title "Mrittika Catering API", version read
  from package.json, bearer and cookie auth schemes, `ErrorResponse` component.
  `pnpm openapi:export` builds and runs `dist/scripts/export-openapi.js`: no listen, no DB connection, keys
  sorted recursively. The script is compiled with tsc because tsx/esbuild does not emit the decorator metadata
  Nest DI needs.
- **Docker**:
  - `node:24.22.1-trixie-slim` in stages deps → build → runtime. Runtime has prod deps only, `USER node`,
    openssl for Prisma's schema engine, and a `HEALTHCHECK` on `/health/live` using `node -e fetch`.
  - The entrypoint runs `prisma migrate deploy` and then `node dist/src/main.js`.
  - Compose: `postgres:16-alpine` (named volume, healthcheck), `redis:7-alpine` (healthcheck) and `api` (env_file
    .env, URLs overridden to the service hostnames, depends_on healthy, port 4000).
  - `pnpm docker:up` starts only postgres and redis, for `pnpm dev`; `docker compose up` starts everything.
- **Lint**: ESLint flat config with typescript-eslint strict and stylistic type-checked, simple-import-sort,
  no-floating-promises and prettier. lint-staged runs `eslint --fix` and then `prettier --write` on staged `*.ts`,
  and prettier on everything else.
- **Tests**:
  - Vitest unit tests, with v8 coverage thresholds at 60% (`docs/phases/phase-02.md` notes raising them in Phase 15).
  - The e2e `globalSetup` starts postgres:16-alpine and redis:7-alpine with Testcontainers, runs
    `prisma migrate deploy`, and passes the URLs to the tests through `provide`/`inject`.
  - e2e cases: health 200, live 200, unknown route returns the 404 shape with requestId, validation error shape
    on a test-only route, `x-request-id` echoed, health 503 after the Redis container is stopped.

## Scripts (package.json)

dev, start, start:prod, build, lint, lint:fix, typecheck, format, format:check, test, test:watch, test:cov, test:e2e,
db:generate, db:migrate, db:migrate:deploy, db:reset, db:studio, db:seed, openapi:export, docker:up, docker:down,
docker:logs, plus postinstall (prisma generate) and the existing prepare (husky).

## CI (`ci.yml`, made real; codeql.yml untouched)

| Job      | Steps                                                                                                                                       |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| quality  | install, generate, lint, typecheck, format:check                                                                                            |
| test     | unit with coverage, e2e with Testcontainers (Docker is available on ubuntu-latest)                                                          |
| build    | `nest build`, `docker build` (no push)                                                                                                      |
| contract | `openapi:export`, `git diff --exit-code docs/api/openapi.json` (fails with "run pnpm openapi:export and commit"), upload artifact `openapi` |

## Verification (outputs shown)

```bash
pnpm install
pnpm docker:up && docker compose ps            # postgres + redis healthy
pnpm db:generate
pnpm lint && pnpm typecheck && pnpm format:check
pnpm test && pnpm test:e2e
pnpm build
pnpm dev; curl -i :4000/api/v1/health (200 + x-request-id); curl -i :4000/api/v1/nope (404 shape); curl /api/docs
docker compose stop redis; curl health → 503; docker compose start redis
pnpm openapi:export && git diff --exit-code docs/api/openapi.json
docker compose up -d --build api; curl health on the container; docker inspect → User "node", Health "healthy"
```

Then code-reviewer and security-reviewer agents (read-only), fix blockers and majors, commit
`feat(core): nest foundation with config, prisma, redis, health, swagger, docker, ci`, push, open the PR,
`gh pr checks --watch`, then update PROGRESS and CHANGELOG, commit and push.

## Done when

- [ ] `docker compose up` → `/api/v1/health` 200; 503 when redis or db is down
- [ ] Standard error shape with requestId on 404, validation and server errors
- [ ] Swagger at `/api/docs`; `docs/api/openapi.json` committed; CI contract check passes
- [ ] Unit and e2e (Testcontainers) green locally and in CI
- [ ] Docker image builds, runs as non-root, healthcheck passes
- [ ] No business models; Phase 1 files changed only where noted above; nothing outside this repo touched
- [ ] PR link, CI green

## Follow-ups

- Coverage thresholds start at 60% (lines, functions, branches, statements); raise them in Phase 15.
- The runtime image carries the Prisma CLI for `migrate deploy` (881 MB image); Phase 15 can move migrations to
  a release job.
- Health and error responses are documented by terminus and the `ErrorResponse` component; per-route error
  responses get `@ApiResponse` entries as domain endpoints arrive (Phase 4+).

### From the Phase 2 reviews (deferred on purpose)

- Phase 4: move throttler storage to Redis and add per-route limits for login, OTP, checkout and reviews; keep
  tokens out of compressed response bodies (BREACH) by sending them only as cookies.
- Phase 4/7: keep secrets and phone numbers out of query strings (URLs are logged); extend redaction if deeper
  objects carry them.
- Phase 15: pin the base image by digest together with a Dependabot `docker` entry; run migrations as a release job
  with a DDL-capable role so the app user can lose DDL rights.

### Files changed beyond the list above

`pnpm-workspace.yaml` (pnpm 12 `allowBuilds`, the `multer` override, release-age exclusions), `docs/PROJECT_PLAN.md`
(one pointer line to the Phase 2 revisions), `.github/actions/setup/action.yml` (shared CI setup), `test/support/`.

## Risks (resolved during implementation)

- Nest CLI 12 `--exec` for loading `.env` in `pnpm dev`. Fallback: `node --env-file-if-exists` in a small dev
  script.
- Whether swagger 12's `@ApiResponse` accepts a Zod schema directly. Fallback: `z.toJSONSchema()`.
- Prisma 7 migrate in the slim image may need openssl. Checked during the Docker build.
