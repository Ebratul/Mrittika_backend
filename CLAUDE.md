# Mrittika Catering Service — backend

## Product

Bilingual (bn default, en) catering ordering site and admin ERP for mrittikacateringservice.com, Chattogram.
This repo is the API. The website is the sibling repo `../Mrittika_frontend` (GitHub: Mrittika-Frontend).

- Dala packages: one product, variants for 2/3/4/6/8/10 persons, each with its own price.
- Program Menu: tiers BASIC/STANDARD/PREMIUM, per-head price × guests, minGuests; booking flow
  REQUESTED → QUOTED → CONFIRMED → COMPLETED / CANCELLED.
- Set Menu: fixed items, per-person price, minimum quantity.
- Delivery charge is NOT charged at checkout. Orders start with `deliveryCharge = null` and status
  PENDING_CONFIRMATION; admin sets the charge, the order becomes CONFIRMED, the customer gets the final total.
- Admin replaces the owner's Excel: Daily Cash Book, Daily Accounts, Stock statement.

Rules, formulas and open questions: `docs/business-rules.md`. Roles: `docs/rbac.md`. Never invent a price,
menu item or provider; if a value is OPEN there, use a flagged placeholder and say so.

## Stack

NestJS 12 (ESM, TypeScript strict), PostgreSQL 16 + Prisma 7 (adapter-pg), Redis 7 (ioredis; BullMQ in Phase 6),
Zod 4 through Nest's built-in Standard Schema pipe, @nestjs/swagger, @nestjs/terminus, JWT + argon2, Cloudinary,
exceljs, pdfkit, nestjs-pino, helmet, @nestjs/throttler, Vitest + Supertest + Testcontainers.
pnpm, Node 24 LTS. Versions are pinned in `docs/adr/0001-stack.md`. Never add a dependency without recording it
in `docs/adr/`. Prisma: newest stable release only, never an RC or dev tag (ADR 0001).

## Layout

```
Mrittika_backend/
├── CLAUDE.md, .claude/{agents,commands,settings.json}
├── docs/        PROJECT_PLAN.md, PROGRESS.md, business-rules.md, rbac.md, phases/, adr/, api/openapi.json
├── prisma/      schema/*.prisma (one file per domain), migrations/, seed.ts, seed-demo.ts, seed/, seed-data/;
│                prisma.config.ts holds the DB URL. Rules: .claude/rules/database.md, docs/DATABASE_SCHEMA.md
├── src/
│   ├── main.ts, app.module.ts, app.setup.ts (HTTP setup shared by main, e2e and the OpenAPI export)
│   ├── common/  errors, filters, interceptors, pipes, decorators, dto, middleware
│   ├── config/  zod-validated env → AppConfig
│   ├── prisma/, redis/   global modules;   openapi/  document builder
│   ├── generated/prisma/ Prisma client (generated on install, gitignored)
│   └── modules/ health; later auth, users, customers, catalog, menus, media, content, orders, payments, delivery,
│                bookings, notifications, inventory, purchases, expenses, accounts, reports, audit
├── test/        e2e/ (Supertest), setup/ (Testcontainers global setup)
├── scripts/     export-openapi.ts
└── docker-compose.yml, Dockerfile, docker/entrypoint.sh
```

One Nest module per domain. Controllers stay thin; logic lives in services; Prisma is only touched from services.

## Coding rules

- TypeScript strict. No `any`, no non-null `!` to silence the compiler, no unused exports.
- ESM: relative imports end in `.js`. Import the Prisma client from `src/generated/prisma/client.js`.
- Never run `prisma init`: it also writes AI skill folders into `.claude/` and `.agents/`.
- Money is Prisma `Decimal` / `Decimal(12,2)`. Never use JS floats for money; never round in the controller.
- Translatable fields are pairs: `nameBn` required, `nameEn` optional, falling back to bn when read with
  `locale=en`. Order lines snapshot both names.
- Enums for every closed set (roles, order status, payment method, movement type, categories).
- Soft delete (`deletedAt`) and `createdAt`/`updatedAt` on every business table.
- Comments explain why, never what. No boilerplate comments, no leftover TODOs. Small, named services.

## API and security rules

- Prefix `/api/v1`, URI versioning. Error shape `{statusCode, code, message, details, requestId, timestamp}`
  (`ErrorCode` enum; throw `AppError` for domain errors). Lists: return `Paginated<T>`; the interceptor sends
  `{data, meta: {page, pageSize, total, totalPages}}`. See `docs/architecture.md`.
- Validate every input with a Zod schema: `@Body({ schema })`, `@Query({ schema })`, `@Param(name, { schema })`. The server recomputes prices and totals; client amounts are never trusted.
- Every endpoint is documented in Swagger with examples (Bangla where it is user content).
- Every admin route has `@Roles()`; scoped roles (RIDER, KITCHEN) are filtered in the query.
- Every mutating admin action writes `AuditLog` (actor, action, entity, before, after).
- Order status changes go through the state machine in business-rules.md §2.3; illegal transitions return 409.
- Secrets only from env (`.env.example` lists them). Never log tokens, OTPs, passwords or full phone numbers.
- Throttle auth, OTP, review and checkout routes. Helmet and a CORS allowlist are always on.
- Contract: after any endpoint change run `pnpm openapi:export` and commit `docs/api/openapi.json`
  (`docs/adr/0002-two-repo-openapi-contract.md`).

## Testing rules

- Every feature ships with tests. Vitest unit tests next to the code (`*.spec.ts`; ≥ 80% line coverage on
  services), at least one e2e test per endpoint in `test/e2e/` against real Postgres and Redis containers.
- Business formulas are tested with the real sample rows from business-rules.md (e.g. Chicken Roast
  13 + 160 − 63 = 110, value ৳4,675).
- RBAC: allowed and denied cases per role. Price tampering and illegal transitions have negative tests.

## Workflow

- Each phase: `/phase NN` → approve `docs/phases/phase-NN.md` → implement → `/review` → `/ship`.
- Branch `<type>/phase-NN-<slug>`, Conventional Commits (commitlint enforces), squash merge.
- Subagents: `nest-architect` (modules, schema), `api-tester` (tests), `security-reviewer` (read-only audit),
  `code-reviewer` (read-only diff review, must not have written the code), `docs-writer`.

## Definition of done

1. The phase's "Done when" list is fully checked.
2. `pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e && pnpm build` pass.
3. Swagger and `docs/api/openapi.json` are current.
4. code-reviewer has no open blocker or major findings.
5. `docs/PROGRESS.md` and `CHANGELOG.md` are updated; the PR is green.

## Commands

```
pnpm install                     deps, git hooks, prisma generate
pnpm docker:up | docker:down | docker:logs   postgres + redis for local dev
pnpm dev                         watch mode, loads .env;   pnpm build, pnpm start:prod
pnpm lint | lint:fix | typecheck | format | format:check
pnpm test | test:watch | test:cov            unit (Vitest)
pnpm test:e2e                    e2e with Testcontainers (needs Docker)
pnpm db:generate | db:migrate | db:migrate:deploy | db:reset | db:studio
pnpm db:seed | db:seed:demo      reference data (idempotent) | demo day (never in production)
pnpm openapi:export              writes docs/api/openapi.json (CI fails if it is stale)
docker compose up -d --build     full stack including the api container
```
