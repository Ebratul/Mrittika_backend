# 0001. Backend stack and pinned versions

- Status: Accepted
- Date: 2026-10-27

## Context

The API serves a bilingual public catalogue and ordering flow, and an admin ERP that replaces three Excel
workbooks (cash book, daily accounts, stock). It needs exact money arithmetic, role-based access for five staff
roles, background jobs (notifications, recurring expenses, nightly stock snapshots), Excel and PDF export with
Bangla text, and an OpenAPI document the frontend generates types from (ADR 0002).

## Decision

NestJS on Node LTS with TypeScript strict, PostgreSQL 16 through Prisma, Redis 7 for BullMQ, pnpm as package
manager. Swagger is generated from code. Money uses Prisma `Decimal` (`Decimal(12,2)` columns).

Versions below were checked with `npm view <pkg> version` and `dist-tags` on 2026-10-27. Packages marked
Phase 1 are installed now; the rest are the target for the phase that installs them and are re-checked then.

| Concern          | Package                                                                    | Version                                      | Installed in |
| ---------------- | -------------------------------------------------------------------------- | -------------------------------------------- | ------------ |
| Runtime          | Node.js LTS (Krypton)                                                      | 24.22.1 (`.nvmrc`), engines `>=24.15.0 <25`  | Phase 1      |
| Package manager  | pnpm                                                                       | 12.15.0 (`packageManager`)                   | Phase 1      |
| Formatting       | prettier                                                                   | 3.9.10                                       | Phase 1      |
| Git hooks        | husky / lint-staged                                                        | 9.1.7 / 17.6.0                               | Phase 1      |
| Commit lint      | @commitlint/cli, @commitlint/config-conventional                           | 21.2.4                                       | Phase 1      |
| Language         | typescript                                                                 | 6.0.3                                        | Phase 2      |
| Lint             | eslint / @eslint/js / typescript-eslint / eslint-config-prettier / globals | 10.13.0 / 10.0.1 / 8.72.1 / 10.1.8 / 17.13.0 | Phase 2      |
| Framework        | @nestjs/core, @nestjs/common, @nestjs/platform-express                     | 12.2.0                                       | Phase 2      |
| CLI              | @nestjs/cli                                                                | 12.0.10                                      | Phase 2      |
| Config           | @nestjs/config                                                             | 12.0.1                                       | Phase 2      |
| API docs         | @nestjs/swagger                                                            | 12.0.4                                       | Phase 2      |
| Validation       | nestjs-zod / zod                                                           | 5.5.0 / 4.6.7                                | Phase 2      |
| Logging          | nestjs-pino / pino                                                         | 5.3.1 / 10.4.0                               | Phase 2      |
| Security headers | helmet                                                                     | 8.3.0                                        | Phase 2      |
| Rate limit       | @nestjs/throttler                                                          | 6.7.1                                        | Phase 2      |
| ORM              | prisma / @prisma/client                                                    | 7.10.1                                       | Phase 2      |
| ERD              | prisma-erd-generator                                                       | 3.2.1                                        | Phase 3      |
| Auth             | @nestjs/jwt / argon2                                                       | 12.0.3 / 0.45.1                              | Phase 4      |
| Media            | cloudinary                                                                 | 2.11.0                                       | Phase 5      |
| Jobs             | bullmq / @nestjs/bullmq / ioredis                                          | 6.4.2 / 12.0.0 / 6.0.0                       | Phase 6      |
| Email            | resend                                                                     | 6.34.1                                       | Phase 6      |
| PDF              | pdfkit                                                                     | 0.20.2                                       | Phase 6      |
| Excel            | exceljs                                                                    | 4.4.0                                        | Phase 7      |
| Tests            | jest / supertest                                                           | 30.5.2 / 7.3.1                               | Phase 2      |
| Tests (DB)       | testcontainers / @testcontainers/postgresql                                | 12.2.1                                       | Phase 2      |
| Database / cache | PostgreSQL / Redis (Docker images)                                         | 16 / 7                                       | Phase 2      |

### Versions deliberately behind `latest`

- **TypeScript 6.0.3, not 7.0.2.** typescript-eslint 8.72.1 declares `typescript >=4.8.4 <6.1.0`, and
  @nestjs/cli 12.0.10 depends on `typescript ~6.0.2`. Move to 7.x when both support it.
- **Prisma 7.10.1, not 8.0.0-rc.27.** npm's `latest` tag for `prisma` points at a release candidate;
  `@prisma/client@latest` and `prisma@prev` are 7.10.1, the newest stable. Keep CLI and client on the same version.
- **Node 24, not 26.** 26 is the Current line and not LTS yet.

## Consequences

- One language and one toolchain across both repos; strict TypeScript catches contract drift early.
- Prisma migrations are the only way the schema changes; raw SQL is reserved for reports and views.
- Packages not in this table need a new ADR or an update to this one before they are added.
- Pinned versions are exact (`save-exact`); Dependabot proposes upgrades weekly.
