# Progress

Both repos keep this table in step. Phases 1 and 15 touch both repos; 2–7 are backend, 8–14 frontend.

| Phase                                                 | Status      | Branch/PR                                                                                                                                        | Date       | Notes                                                                                                                                       |
| ----------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 Bootstrap, docs, Claude setup                       | done        | [Backend #1](https://github.com/muhammadMilon/Mrittika-Backend/pull/1), [Frontend #1](https://github.com/muhammadMilon/Mrittika-Frontend/pull/1) | 2026-10-27 | CI green; CodeQL skipped while private. Merge both PRs before Phase 2                                                                       |
| 2 Backend foundation                                  | done        | [Backend #2](https://github.com/muhammadMilon/Mrittika-Backend/pull/2)                                                                           | 2026-10-27 | CI green (quality, test incl. Testcontainers e2e, build, contract). Vitest and native Zod validation replace Jest and nestjs-zod (ADR 0001) |
| 3 Database schema & seed                              | done        | [Backend #3](https://github.com/muhammadMilon/Mrittika-Backend/pull/3)                                                                           | 2026-10-27 | Stacked on #2. 42 models, 3 migrations, idempotent seed with flagged placeholders (prisma/seed-data/README.md)                              |
| 4 Auth, RBAC, users, customers                        | not started |                                                                                                                                                  |            |                                                                                                                                             |
| 5 Catalog, menus, content, media API                  | not started |                                                                                                                                                  |            |                                                                                                                                             |
| 6 Orders, payments, delivery, bookings API            | not started |                                                                                                                                                  |            |                                                                                                                                             |
| 7 Inventory, purchases, expenses, reports API         | not started |                                                                                                                                                  |            |                                                                                                                                             |
| 8 Frontend foundation & design system                 | not started |                                                                                                                                                  |            |                                                                                                                                             |
| 9 Public pages                                        | not started |                                                                                                                                                  |            |                                                                                                                                             |
| 10 Shop, dala, program & set menu                     | not started |                                                                                                                                                  |            |                                                                                                                                             |
| 11 Cart, checkout, tracking, account                  | not started |                                                                                                                                                  |            |                                                                                                                                             |
| 12 Admin I: shell, dashboard, catalog, content        | not started |                                                                                                                                                  |            |                                                                                                                                             |
| 13 Admin II: orders, bookings, riders, customers      | not started |                                                                                                                                                  |            |                                                                                                                                             |
| 14 Admin III: cash book, accounts, inventory, reports | not started |                                                                                                                                                  |            |                                                                                                                                             |
| 15 Hardening, SEO, docs, deploy                       | not started |                                                                                                                                                  |            |                                                                                                                                             |

## Next session starts here

Phase 4 — Auth, RBAC, users, customers. Merge PR #2, then PR #3 (GitHub retargets #3 to `main` when #2 is
merged), then:

```bash
cd /storage/Mrittika/Mrittika_backend && git switch main && git pull && pnpm install && pnpm docker:up && claude
/phase 04
```

Phase 4 builds on `User`, `RefreshToken`, `Customer`, `CustomerAddress` and `OtpCode`, uses `PrismaService.db`
(soft delete) and argon2 (already installed). Decide the refresh token lifetime and which staff member gets which
role (`docs/rbac.md`). The owner's placeholder list is in `prisma/seed-data/README.md`.

The frontend copy of this file still shows Phases 2–3 as not started; it is synced when Phase 8 starts.
