# Changelog

All notable changes to this repository are recorded here. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).
Versions follow [Semantic Versioning](https://semver.org/); v1.0.0 is tagged at the end of Phase 15.

## [Unreleased]

### Added

- Phase 3: complete Prisma schema in `prisma/schema/*.prisma`: 42 models and 19 enums for identity, catalog,
  menus, orders, delivery and events, inventory and purchases, expenses, content and system; UUIDv7 ids,
  `Decimal(12,2)` money, `Decimal(12,3)` stock quantities.
- Phase 3: migrations `init_schema`, `search_trgm` (pg_trgm and GIN trigram indexes on product names and customer
  phone) and `check_constraints` (55 checks: non-negative money, order total formula, delivery charge before
  confirmation, dala person counts, rating 1–5, phone format, stock sign and closing formula).
- Phase 3: soft-delete client extension, exposed as `PrismaService.db`.
- Phase 3: `pnpm db:seed` (idempotent reference data with flagged placeholders) and `pnpm db:seed:demo` (one
  demo cash book and stock day, blocked in production).
- Phase 3: database e2e suite (migrations, drift, indexes, constraints, soft delete, seeds, demo totals, decimal
  precision); `docs/DATABASE_SCHEMA.md` with ERD; ADRs 0003–0005.
- Phase 2: NestJS 12 application (ESM) with Zod-validated configuration that lists every bad key at startup.
- Phase 2: Prisma 7 with the pg adapter (schema has no models yet), Redis client, `/api/v1/health` (database,
  Redis, memory; 503 when a dependency is down) and `/api/v1/health/live`.
- Phase 2: uniform error responses with `code` and `requestId`, request ids, pino logging with redaction,
  helmet, CORS allowlist, compression, 1 MB body limit, global rate limiting, request timeout, list envelope.
- Phase 2: Swagger UI at `/api/docs` and `pnpm openapi:export` writing `docs/api/openapi.json`.
- Phase 2: Dockerfile (non-root, healthcheck, migrations on start) and docker-compose for postgres, redis and api.
- Phase 2: ESLint with typescript-eslint type-checked rules; Vitest unit tests; e2e tests on Testcontainers.
- Phase 2: CI jobs for quality, tests, build (including the Docker image) and the OpenAPI contract check.
- Phase 2: `docs/architecture.md`.
- Phase 1: project plan, business rules, ADRs 0001–0002, progress tracker and phase-01 plan in `docs/`.
- Phase 1: CLAUDE.md, Claude Code subagents, `/phase`, `/review` and `/ship` commands, project permissions.
- Phase 1: Prettier, Husky, lint-staged and commitlint; CI, CodeQL and Dependabot workflows; PR and issue templates.
- Phase 1: pnpm 12.15.0 with exact version pinning, Node 24.22.1 LTS.

### Changed

- Phase 3: argon2 is installed in Phase 3 for the seed; prisma-erd-generator is not used (ADR 0001, "Phase 3
  revisions"). The seed admin variables are `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD`.
- Phase 2: tests use Vitest instead of Jest, and validation uses Nest 12's built-in Standard Schema support
  instead of nestjs-zod (ADR 0001, "Phase 2 revisions").
