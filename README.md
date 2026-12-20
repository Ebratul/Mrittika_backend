# Mrittika Catering Service — backend

API and admin services for [mrittikacateringservice.com](https://mrittikacateringservice.com), a bilingual
(বাংলা / English) catering business in Chattogram. It serves the public catalogue (dala packages for 2–10
persons, program menus, set menus) and the order flow, where the delivery charge is set by admin after the
order. It also runs the admin ERP that replaces the owner's Excel cash book, daily accounts and stock sheet.

The website lives in a separate repo, [Mrittika-Frontend](https://github.com/muhammadMilon/Mrittika-Frontend).
The two are linked only by `docs/api/openapi.json` ([ADR 0002](docs/adr/0002-two-repo-openapi-contract.md)).

## Stack

NestJS 12 (ESM, TypeScript strict), PostgreSQL 16 with Prisma 7, Redis 7, MinIO for images, Zod 4 validation, Swagger, pino
logging, Vitest with Testcontainers. Exact versions and the reasons for them: [ADR 0001](docs/adr/0001-stack.md).
How requests, errors and logs work: [docs/architecture.md](docs/architecture.md).

## Prerequisites

- Node.js 24 LTS (`nvm use` reads `.nvmrc`)
- pnpm 12 (`corepack enable`; the version comes from `packageManager` in package.json)
- Docker with Compose, for the database, Redis and the e2e tests

## Setup

```bash
git clone https://github.com/muhammadMilon/Mrittika-Backend.git Mrittika_backend && cd Mrittika_backend
cp .env.example .env
pnpm install          # dependencies, git hooks, Prisma client
pnpm docker:up        # postgres, redis and minio, waits until healthy
pnpm db:migrate:deploy && pnpm db:seed   # schema and reference data (set SEED_ADMIN_* in .env first)
pnpm dev              # http://localhost:4000/api/v1/health
```

| URL                                         |                                                 |
| ------------------------------------------- | ----------------------------------------------- |
| http://localhost:4000/api/v1/health         | Readiness: database, Redis, memory (200 or 503) |
| http://localhost:4000/api/v1/health/live    | Liveness, no dependencies                       |
| http://localhost:4000/api/docs              | Swagger UI (when `SWAGGER_ENABLED=true`)        |
| http://localhost:4000/api/docs/openapi.json | The same document Swagger UI shows              |

To run the API in a container as well: `docker compose up -d --build`.

## Environment

Copy `.env.example` to `.env`. The app validates every key at startup and exits listing the bad ones.

| Key                                                                                       | Required                | Default                          | Purpose                                                                                                                      |
| ----------------------------------------------------------------------------------------- | ----------------------- | -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`, `REDIS_URL`                                                               | yes                     | —                                | Postgres and Redis connections                                                                                               |
| `POSTGRES_*`, `REDIS_PASSWORD`, `*_PORT`                                                  | compose                 | —                                | Local containers (`docker-compose.yml`)                                                                                      |
| `NODE_ENV`                                                                                | no                      | `production`                     | `development` enables pretty logs and error messages                                                                         |
| `PORT`, `API_PREFIX`                                                                      | no                      | `4000`, `api`                    | Routes are `/<API_PREFIX>/v1/...`                                                                                            |
| `CORS_ORIGINS`                                                                            | no                      | none                             | Allowed frontend origins (credentials); also the CSRF origin allowlist; https in production                                  |
| `TRUST_PROXY`                                                                             | no                      | `false`                          | Which proxies to trust for the client IP                                                                                     |
| `THROTTLE_TTL`, `THROTTLE_LIMIT`                                                          | no                      | `60000`, `100`                   | Global per-IP rate limit                                                                                                     |
| `REQUEST_TIMEOUT_MS`, `LOG_LEVEL`, `SWAGGER_ENABLED`                                      | no                      | `30000`, `info`, `false`         | Swagger must be off in production                                                                                            |
| `JWT_ACCESS_SECRET`                                                                       | yes                     | —                                | Signs access tokens; 32+ characters (`openssl rand -base64 48`)                                                              |
| `JWT_ACCESS_TTL`, `CUSTOMER_ACCESS_TTL`                                                   | no                      | `15m`, `30m`                     | Staff / customer access token lifetime                                                                                       |
| `STAFF_REFRESH_TTL`, `CUSTOMER_REFRESH_TTL`                                               | no                      | `7d`, `30d`                      | Refresh session lifetime per sign-in                                                                                         |
| `COOKIE_DOMAIN`                                                                           | no                      | host only                        | Refresh cookie domain                                                                                                        |
| `COOKIE_SECURE`                                                                           | no                      | `true`                           | Must be `true` in production; `false` only for plain-http local development                                                  |
| `OTP_PEPPER`                                                                              | yes                     | —                                | HMAC key for stored OTP codes; 32+ characters                                                                                |
| `OTP_TTL_SECONDS`                                                                         | no                      | `300`                            | OTP lifetime (60–900)                                                                                                        |
| `DEMO_CUSTOMER_PHONE`                                                                     | no                      | —                                | Demo number that gets no SMS and signs in with `DEMO_CUSTOMER_CODE`; development and test only, production refuses it        |
| `DEMO_CUSTOMER_CODE`                                                                      | no                      | —                                | 6-digit sign-in code for the demo number; development and test only, production refuses it                                   |
| `SMS_PROVIDER`                                                                            | no                      | `console`                        | `console` logs messages (dev/test only); production refuses it until a gateway is added                                      |
| `EMAIL_PROVIDER`                                                                          | no                      | `console`                        | `console` logs order emails (dev/test); `none` turns email off; production refuses `console`                                 |
| `SITE_URL`                                                                                | no                      | —                                | Website URL for tracking links in messages (https in production)                                                             |
| `QUEUE_WORKERS`                                                                           | no                      | `true`                           | `false` stops this process from running queue workers (messages, nightly stock and expense jobs)                             |
| `PDF_RENDERER`, `CHROMIUM_PATH`                                                           | no                      | `chromium`, Playwright's browser | Invoice / kitchen-ticket PDFs (ADR 0010); install the browser with `pnpm exec playwright-core install --only-shell chromium` |
| `BKASH_BASE_URL`, `BKASH_APP_KEY`, `BKASH_APP_SECRET`, `BKASH_USERNAME`, `BKASH_PASSWORD` | for bKash               | sandbox address                  | bKash online payment (ADR 0012); production refuses the sandbox                                                              |
| `API_PUBLIC_URL`                                                                          | for bKash in production | `http://localhost:PORT`          | This API as browsers reach it                                                                                                |
| `CHATBOT_AGENT_URL`, `CHATBOT_AGENT_TOKEN`                                                | for the chat            | —                                | Address of the Mrittika_rag_agent service and the 32+ character token it shares with the API (ADR 0011)                      |
| `SETTINGS_ENCRYPTION_KEY`                                                                 | for the chat            | —                                | Seals the API keys saved in the admin panel; 32+ characters                                                                  |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`                                                 | for `db:seed`           | —                                | First SUPER_ADMIN, created only while none exists                                                                            |
| `STORAGE_DRIVER`                                                                          | no                      | `minio`                          | `minio`, `s3` (any S3 bucket) or `local` (files in `MEDIA_LOCAL_DIR`, served at `/media`)                                    |
| `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`                                                   | minio / s3              | —, `us-east-1`, `mrittika-media` | Bucket location; the endpoint is required for minio                                                                          |
| `S3_ACCESS_KEY`, `S3_SECRET_KEY`                                                          | in production           | —                                | Bucket credentials; docker-compose also uses them as the MinIO root user                                                     |
| `MEDIA_PUBLIC_BASE_URL`                                                                   | in production           | —                                | Public URL of the bucket or its CDN (https in production)                                                                    |
| `MINIO_PORT`, `MINIO_CONSOLE_PORT`                                                        | compose                 | `9010`, `9011`                   | Host ports of MinIO's S3 API and its development console                                                                     |

Security model, tokens and limits: [docs/SECURITY.md](docs/SECURITY.md). Auth flows and error codes:
[docs/API_SPEC.md](docs/API_SPEC.md).

## Scripts

| Script                                               | What it does                                                                                                      |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `pnpm dev`                                           | Watch mode, loads `.env`                                                                                          |
| `pnpm build` / `pnpm start:prod`                     | Compile to `dist/` / run the compiled app                                                                         |
| `pnpm lint` / `lint:fix`                             | ESLint (typescript-eslint strict, type-checked)                                                                   |
| `pnpm typecheck`                                     | `tsc --noEmit`                                                                                                    |
| `pnpm format` / `format:check`                       | Prettier                                                                                                          |
| `pnpm test` / `test:watch` / `test:cov`              | Unit tests (Vitest), coverage with thresholds                                                                     |
| `pnpm test:e2e` / `test:e2e:cov`                     | e2e tests against Postgres and Redis started by Testcontainers (Docker required); `:cov` adds coverage thresholds |
| `pnpm db:generate`                                   | Regenerate the Prisma client (also runs after every install)                                                      |
| `pnpm db:migrate` / `db:migrate:deploy` / `db:reset` | Create and apply migrations in dev / apply in prod / reset                                                        |
| `pnpm db:studio`                                     | Prisma Studio                                                                                                     |
| `pnpm db:seed`                                       | Reference data (admin from `SEED_ADMIN_*`, catalog, zones, …); safe to rerun                                      |
| `pnpm db:seed:demo`                                  | Demo cash book and stock day for report testing; refuses `NODE_ENV=production`                                    |
| `pnpm auth:unlock <email>`                           | Clear sign-in backoff and locks of one staff account (when no SUPER_ADMIN can sign in)                            |
| `pnpm stock:snapshot --from <day> --to <day>`        | Write stock snapshots for past Dhaka days (the nightly job does yesterday)                                        |
| `pnpm openapi:export`                                | Write `docs/api/openapi.json`; commit it with any endpoint change                                                 |
| `pnpm docker:up` / `docker:down` / `docker:logs`     | Local postgres, redis and minio                                                                                   |

## Troubleshooting

- **`docker compose` says `set POSTGRES_PASSWORD in .env`.** Compose reads `.env` for the database and Redis
  passwords; copy `.env.example` first. Use URL-safe characters, because the passwords are part of the URLs.
- **Port 5432 or 6379 already in use.** Set `POSTGRES_PORT` and `REDIS_PORT` in `.env` to free ports and change
  the ports in `DATABASE_URL` and `REDIS_URL` to match.
- **The app exits with "Invalid environment".** The message lists every bad key; compare with `.env.example`.
- **`Cannot find module '.../generated/prisma/client.js'`.** Run `pnpm db:generate`. The client is generated, not
  committed.
- **`/health` returns 503.** `details.error` names the failing dependency; `pnpm docker:up` restarts it. The
  cause is in the app log.
- **Rate limits count every client as one IP behind a proxy, or not at all.** Set `TRUST_PROXY` to match the
  proxies in front of the API (see `.env.example`).
- **e2e tests fail to start.** Testcontainers needs a running Docker daemon your user can access (`docker ps`)
  and free disk space where Docker keeps its data.
- **`docker compose up` starts the api container, which exits with `SMS_PROVIDER=console is not allowed in
production`.** The container runs with `NODE_ENV=production`, and no real SMS gateway exists yet (open
  question). Use `pnpm dev` locally until one is configured.
- **Sign-in from the browser answers 403 `CSRF_FAILED`.** Send `X-Requested-With: mcs` and make sure the page's
  origin is in `CORS_ORIGINS`.
- **`db:seed` says `Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD`.** Add both to `.env`; the password needs
  12+ characters. An existing admin with that email is left unchanged.
- **pnpm reports ignored builds.** Only the scripts listed under `allowBuilds` in `pnpm-workspace.yaml` run;
  add a package there only after checking what its script does.

## Documentation

| File                                             | Contents                                                       |
| ------------------------------------------------ | -------------------------------------------------------------- |
| [docs/SRS.md](docs/SRS.md)                       | Functional and non-functional requirements                     |
| [docs/architecture.md](docs/architecture.md)     | Module layout, request lifecycle, error codes, logging, config |
| [docs/business-rules.md](docs/business-rules.md) | Domain rules, formulas, open questions                         |
| [docs/SECURITY.md](docs/SECURITY.md)             | Authentication, tokens, CSRF, rate limits, lockout, logging    |
| [docs/API_SPEC.md](docs/API_SPEC.md)             | Conventions, auth flows, endpoint list, error codes            |
| [docs/rbac.md](docs/rbac.md)                     | Roles and permission matrix                                    |
| [docs/PROGRESS.md](docs/PROGRESS.md)             | Phase status and where the next session starts                 |
| [docs/adr/](docs/adr/)                           | Architecture decisions                                         |
| [docs/api/openapi.json](docs/api/openapi.json)   | API contract consumed by the frontend                          |
| [CONTRIBUTING.md](CONTRIBUTING.md)               | Branches, commits, PRs and the phase workflow                  |

## License

Proprietary. See [LICENSE](LICENSE).
