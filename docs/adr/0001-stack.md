# 0001. Backend stack and pinned versions

- Status: Accepted (revised in Phase 2, see below)
- Date: 2026-10-27

## Context

The API serves a bilingual public catalogue and ordering flow, and an admin ERP that replaces three Excel
workbooks (cash book, daily accounts, stock). It needs exact money arithmetic, role-based access for five staff
roles, background jobs (notifications, recurring expenses, nightly stock snapshots), Excel and PDF export with
Bangla text, and an OpenAPI document the frontend generates types from (ADR 0002).

## Decision

NestJS 12 on Node LTS with TypeScript strict, as an ESM project. PostgreSQL 16 through Prisma 7 with the `pg`
driver adapter, Redis 7 for caching and (Phase 6) BullMQ, pnpm as package manager. Request validation uses Zod 4
schemas through Nest's built-in Standard Schema pipe, and Swagger reads the same schemas. Money uses Prisma
`Decimal` (`Decimal(12,2)` columns). Tests run on Vitest.

Versions were checked with `npm view <pkg> version` and `dist-tags` on 2026-10-27. The "Installed in" column
says which phase adds the package; later phases re-check before installing.

| Concern            | Package                                                                                                       | Version                                               | Installed in |
| ------------------ | ------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- | ------------ |
| Runtime            | Node.js LTS (Krypton)                                                                                         | 24.22.1 (`.nvmrc`), engines `>=24.15.0 <25`           | Phase 1      |
| Package manager    | pnpm                                                                                                          | 12.15.0 (`packageManager`)                            | Phase 1      |
| Formatting         | prettier                                                                                                      | 3.9.10                                                | Phase 1      |
| Git hooks          | husky / lint-staged                                                                                           | 9.1.7 / 17.6.0                                        | Phase 1      |
| Commit lint        | @commitlint/cli, @commitlint/config-conventional                                                              | 21.2.4                                                | Phase 1      |
| Language           | typescript                                                                                                    | 6.0.3                                                 | Phase 2      |
| Lint               | eslint / @eslint/js / typescript-eslint / eslint-config-prettier / globals / eslint-plugin-simple-import-sort | 10.13.0 / 10.0.1 / 8.72.1 / 10.1.8 / 17.13.0 / 14.0.0 | Phase 2      |
| Framework          | @nestjs/core, @nestjs/common, @nestjs/platform-express, @nestjs/testing                                       | 12.2.0                                                | Phase 2      |
| CLI                | @nestjs/cli, @nestjs/schematics                                                                               | 12.0.10                                               | Phase 2      |
| API docs           | @nestjs/swagger                                                                                               | 12.0.4                                                | Phase 2      |
| Health             | @nestjs/terminus                                                                                              | 12.1.0                                                | Phase 2      |
| Validation         | zod                                                                                                           | 4.6.7                                                 | Phase 2      |
| Logging            | nestjs-pino / pino / pino-http / pino-pretty (dev)                                                            | 5.3.1 / 10.4.0 / 11.0.0 / 13.2.0                      | Phase 2      |
| HTTP hardening     | helmet / compression                                                                                          | 8.3.0 / 1.8.2                                         | Phase 2      |
| Rate limit         | @nestjs/throttler                                                                                             | 6.7.1                                                 | Phase 2      |
| ORM                | prisma / @prisma/client / @prisma/adapter-pg / pg                                                             | 7.10.1 / 7.10.1 / 7.10.1 / 8.23.1                     | Phase 2      |
| Redis client       | ioredis                                                                                                       | 6.0.0                                                 | Phase 2      |
| Runtime support    | reflect-metadata / rxjs                                                                                       | 0.2.2 / 7.8.2                                         | Phase 2      |
| Tests              | vitest / @vitest/coverage-v8 / vite                                                                           | 5.0.5 / 5.0.5 / 8.3.5                                 | Phase 2      |
| Tests (HTTP)       | supertest                                                                                                     | 7.3.1                                                 | Phase 2      |
| Tests (containers) | testcontainers / @testcontainers/postgresql / @testcontainers/redis                                           | 12.2.1                                                | Phase 2      |
| Types              | @types/node / @types/express / @types/pg / @types/compression / @types/supertest                              | 24.19.2 / 5.0.6 / 8.23.1 / 1.8.1 / 7.2.1              | Phase 2      |
| Container base     | node (Docker image)                                                                                           | 24.22.1-trixie-slim                                   | Phase 2      |
| Database / cache   | PostgreSQL / Redis (Docker images)                                                                            | 16-alpine / 7-alpine                                  | Phase 2      |
| Media storage      | MinIO (Chainguard Docker image, pinned by digest, ADR 0009)                                                   | RELEASE.2026-10-23                                    | Phase 5      |
| Password hashing   | argon2                                                                                                        | 0.45.1                                                | Phase 3      |
| Auth               | @nestjs/jwt                                                                                                   | 12.0.3                                                | Phase 4      |
| Media              | @aws-sdk/client-s3 / sharp (ADR 0009)                                                                         | 3.1150.0 / 0.35.5                                     | Phase 5      |
| Jobs               | bullmq                                                                                                        | 6.4.2                                                 | Phase 6      |
| Email              | none yet (console provider, Phase 6 D5)                                                                       | —                                                     | —            |
| PDF                | playwright-core / @fontsource/noto-sans-bengali (ADR 0010)                                                    | 1.64.1 / 5.3.0                                        | Phase 6      |
| Excel              | exceljs                                                                                                       | 4.4.0                                                 | Phase 7      |

### Versions deliberately behind `latest`

- **TypeScript 6.0.3, not 7.0.2.** typescript-eslint 8.72.1 declares `typescript >=4.8.4 <6.1.0`, and
  @nestjs/cli 12.0.10 depends on `typescript ~6.0.2`. Move to 7.x when both support it.
- **Prisma 7.10.1, not 8.0.0-rc.27.** npm's `latest` tag for `prisma` points at a release candidate;
  `@prisma/client@latest` and `prisma@prev` are 7.10.1, the newest stable. Keep CLI, client and adapter on the
  same version.
- **@types/node 24, not 26.** The types follow the Node major the code runs on.
- **Node 24, not 26.** 26 was the Current line, not LTS, when this was written.

## Phase 2 revisions

Scaffolding NestJS 12 showed three assumptions from Phase 1 were wrong.

1. **ESM and Vitest instead of Jest.** Every `@nestjs/*` 12 package is `"type": "module"`, and the Nest CLI 12
   scaffold generates an ESM project tested with Vitest. Jest only runs ESM behind `--experimental-vm-modules`.
   Vitest 5 on Vite 8 emits decorator metadata, so dependency injection works in tests without SWC. The
   repository is `"type": "module"` with `nodenext` resolution.
2. **No nestjs-zod.** nestjs-zod 5.5.0 declares peers `@nestjs/common ^10 || ^11` and
   `@nestjs/swagger ^7.4.2 || ^8 || ^11`; its Nest 12 issue (#471) is open. Nest 12 has a built-in
   `StandardSchemaValidationPipe` and `@Body({ schema })`-style parameters. @nestjs/swagger 12 converts Standard
   Schema to OpenAPI, and Zod 4.6.7 implements both `~standard.validate` and `~standard.jsonSchema`.
3. **No @nestjs/config.** A single Zod parse of `process.env` in a small `ConfigModule` gives a typed `AppConfig`
   and one error listing every bad key. @nestjs/config would add an untyped `get()` on top.

Also from Phase 2:

- Prisma 7 needs `prisma.config.ts` for the connection URL, the `prisma-client` generator with an explicit
  output (`src/generated/prisma`), and a driver adapter (`@prisma/adapter-pg`).
- `prisma` is a runtime dependency because the container runs `prisma migrate deploy` on start. Its CLI
  dependencies make up most of the image's `node_modules` (420 MB of an 881 MB image). Phase 15 can move
  migrations to a release job and drop the CLI from the runtime image.
- The Nest 12 scaffold lints with oxlint. ESLint stays, because the project uses typescript-eslint's
  type-checked rule sets.
- pnpm 12 blocks dependency install scripts unless `pnpm-workspace.yaml` allows them. Only `prisma` and
  `@prisma/engines` (schema engine download) are allowed.
- `pnpm-workspace.yaml` overrides `multer` to 2.5.0 (GHSA-q7qp-rjg7-q26m; @nestjs/platform-express 12.2.0 pins
  2.4.0). Remove the override when Nest ships the fix. It also lists `minimumReleaseAgeExclude` entries that
  pnpm 12 added for typescript-eslint 8.72.1, which was younger than pnpm's default minimum release age.

## Phase 3 revisions

- **argon2 0.45.1 moved from Phase 4 to Phase 3.** The reference seed hashes the first SUPER_ADMIN's password
  with argon2id, and Phase 4 must verify it with the same library. Its install script only checks for the
  prebuilt binary, so `pnpm-workspace.yaml` allows it.
- **No prisma-erd-generator.** It renders through `@mermaid-js/mermaid-cli`, which downloads headless Chromium on
  install and into the Docker build. The ERD is a Mermaid block in `docs/DATABASE_SCHEMA.md` that GitHub renders,
  and the e2e suite fails when a model is missing from it.
- **Prisma preview feature `partialIndexes`.** It lets the schema declare the two partial unique indexes (one default address per customer, one live payment per method and transaction id), so `migrate dev` does not drop them.
  Review it on every Prisma upgrade; it may become GA or change syntax.

## Phase 4 revisions

- **@nestjs/jwt 12.0.3** installed (peer `@nestjs/common ^12`). It signs and verifies HS256 access tokens; secrets
  are passed per call from `AppConfig`, so `JwtModule.register({})` holds none.
- **No cookie-parser, no throttler storage package, no password-strength library.** Reading one cookie, a
  Redis-backed `ThrottlerStorage` on the existing ioredis client, and a short common-password list are a few
  lines each in `src/`.
- argon2 parameters are pinned in `src/common/auth/argon2-options.ts` (argon2id, 64 MiB, t = 3, p = 4) and shared
  by the API and the seed.

## Phase 5 revisions

- **No cloudinary.** Media is self-hosted (ADR 0009): `@aws-sdk/client-s3` 3.1150.0 talks to MinIO or any S3
  bucket, `sharp` 0.35.5 makes the WebP variants. client-s3 is two weeks behind `latest` on purpose: the AWS SDK
  publishes daily, and newer releases are still inside pnpm's minimum release age.
- **No multer types or upload library.** Uploads use the `FileInterceptor` from `@nestjs/platform-express`
  (multer 2.5.0 through the existing override), with memory storage and limits in `src/modules/media/image-upload.ts`.
- MinIO image: `cgr.dev/chainguard/minio`, pinned by digest, in docker-compose and the e2e Testcontainers setup.

## Phase 6 revisions

- **bullmq 6.4.2 without @nestjs/bullmq.** The Nest wrapper only adds decorators over BullMQ's own `Queue` and
  `Worker`; one provider (`notification.queue.ts`) creates both on separate ioredis connections. msgpackr-extract
  (an optional native speed-up) is denied in `pnpm-workspace.yaml`; msgpackr falls back to JavaScript.
- **No pdfkit.** It does not shape Bangla; PDFs come from headless Chromium (ADR 0010) with playwright-core
  1.64.1, the release that matches Chromium build 1248, and Noto Sans Bengali from @fontsource 5.3.0.
- **No resend.** Email goes through an `EmailProvider` interface with a console provider until the owner picks
  a provider; production must set `EMAIL_PROVIDER=none` until then.

## Phase 7 revisions

- **exceljs 4.4.0** writes the Excel reports. It pins uuid 8, which has GHSA-w5hq-g745-h8pq (v3/v5/v6 with a
  caller buffer; exceljs only calls v4); `pnpm-workspace.yaml` overrides `exceljs>uuid` to 11.1.1, which keeps
  the CommonJS `require` exceljs uses. exceljs has had no release since 2023; if it stays unmaintained, a later
  phase should look at a maintained writer.
- Report PDFs reuse the Phase 6 Chromium renderer (ADR 0010); the nightly jobs reuse BullMQ.

## Consequences

- One language and one toolchain across both repos; strict TypeScript catches contract drift early.
- Relative imports carry `.js` extensions (ESM). Tools that do not emit decorator metadata (tsx, esbuild) cannot
  run Nest code, so scripts are compiled with `nest build` before they run.
- Prisma migrations are the only way the schema changes; raw SQL is reserved for reports and views.
- Packages not in this table need a new ADR or an update to this one before they are added.
- Pinned versions are exact (`saveExact` in `pnpm-workspace.yaml`); Dependabot proposes upgrades weekly.
