# Mrittika Catering Service — backend

API and admin services for [mrittikacateringservice.com](https://mrittikacateringservice.com), a bilingual
(বাংলা / English) catering business in Chattogram. It serves the public catalogue (dala packages for 2–10
persons, program menus, set menus) and the order flow, where the delivery charge is set by admin after the
order. It also runs the admin ERP that replaces the owner's Excel cash book, daily accounts and stock sheet.

The website lives in a separate repo, [Mrittika-Frontend](https://github.com/muhammadMilon/Mrittika-Frontend).
The two are linked only by `docs/api/openapi.json` ([ADR 0002](docs/adr/0002-two-repo-openapi-contract.md)).

## Stack

NestJS 12 (ESM, TypeScript strict), PostgreSQL 16 with Prisma 7, Redis 7, Zod 4 validation, Swagger, pino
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
pnpm docker:up        # postgres + redis, waits until healthy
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

## Scripts

| Script                                               | What it does                                                                     |
| ---------------------------------------------------- | -------------------------------------------------------------------------------- |
| `pnpm dev`                                           | Watch mode, loads `.env`                                                         |
| `pnpm build` / `pnpm start:prod`                     | Compile to `dist/` / run the compiled app                                        |
| `pnpm lint` / `lint:fix`                             | ESLint (typescript-eslint strict, type-checked)                                  |
| `pnpm typecheck`                                     | `tsc --noEmit`                                                                   |
| `pnpm format` / `format:check`                       | Prettier                                                                         |
| `pnpm test` / `test:watch` / `test:cov`              | Unit tests (Vitest), coverage with thresholds                                    |
| `pnpm test:e2e`                                      | e2e tests against Postgres and Redis started by Testcontainers (Docker required) |
| `pnpm db:generate`                                   | Regenerate the Prisma client (also runs after every install)                     |
| `pnpm db:migrate` / `db:migrate:deploy` / `db:reset` | Create and apply migrations in dev / apply in prod / reset                       |
| `pnpm db:studio`                                     | Prisma Studio                                                                    |
| `pnpm db:seed`                                       | Reference data (admin from `SEED_ADMIN_*`, catalog, zones, …); safe to rerun     |
| `pnpm db:seed:demo`                                  | Demo cash book and stock day for report testing; refuses `NODE_ENV=production`   |
| `pnpm openapi:export`                                | Write `docs/api/openapi.json`; commit it with any endpoint change                |
| `pnpm docker:up` / `docker:down` / `docker:logs`     | Local postgres and redis                                                         |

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
- **`db:seed` says `Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD`.** Add both to `.env`; the password needs
  12+ characters. An existing admin with that email is left unchanged.
- **pnpm reports ignored builds.** Only the scripts listed under `allowBuilds` in `pnpm-workspace.yaml` run;
  add a package there only after checking what its script does.

## Documentation

| File                                             | Contents                                                       |
| ------------------------------------------------ | -------------------------------------------------------------- |
| [docs/PROJECT_PLAN.md](docs/PROJECT_PLAN.md)     | Full 15-phase plan, the source of truth                        |
| [docs/architecture.md](docs/architecture.md)     | Module layout, request lifecycle, error codes, logging, config |
| [docs/business-rules.md](docs/business-rules.md) | Domain rules, formulas, open questions                         |
| [docs/rbac.md](docs/rbac.md)                     | Roles and permission matrix                                    |
| [docs/PROGRESS.md](docs/PROGRESS.md)             | Phase status and where the next session starts                 |
| [docs/phases/](docs/phases/)                     | One plan per phase                                             |
| [docs/adr/](docs/adr/)                           | Architecture decisions                                         |
| [docs/api/openapi.json](docs/api/openapi.json)   | API contract consumed by the frontend                          |
| [CONTRIBUTING.md](CONTRIBUTING.md)               | Branches, commits, PRs, running a phase with Claude Code       |

## License

Proprietary. See [LICENSE](LICENSE).
