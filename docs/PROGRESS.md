# Progress

Both repos keep this table in step. Phases 1 and 15 touch both repos; 2–7 are backend, 8–14 frontend.

| Phase                                                 | Status      | Branch/PR                                                                                                                                        | Date       | Notes                                                                                                          |
| ----------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ---------- | -------------------------------------------------------------------------------------------------------------- |
| 1 Bootstrap, docs, tooling                            | done        | [Backend #1](https://github.com/muhammadMilon/Mrittika-Backend/pull/1), [Frontend #1](https://github.com/muhammadMilon/Mrittika-Frontend/pull/1) | 2026-10-27 | CI green; CodeQL skipped while private. Merge both PRs before Phase 2                                          |
| 2 Backend foundation                                  | done        | [Backend #2](https://github.com/muhammadMilon/Mrittika-Backend/pull/2)                                                                           | 2026-10-27 | Squash-merged with Phase 3 as 8192700. Vitest and native Zod validation replace Jest and nestjs-zod (ADR 0001) |
| 3 Database schema & seed                              | done        | [Backend #3](https://github.com/muhammadMilon/Mrittika-Backend/pull/3) (in #2)                                                                   | 2026-10-27 | 42 models, 3 migrations, idempotent seed with flagged placeholders (prisma/seed-data/README.md)                |
| 4 Auth, RBAC, users, customers                        | done        | [Backend #4](https://github.com/muhammadMilon/Mrittika-Backend/pull/4)                                                                           | 2026-10-27 | 27 endpoints; staff + customer auth, RBAC map, audit; SMS provider still open (console only)                   |
| 5 Catalog, menus, content, media API                  | not started |                                                                                                                                                  |            |                                                                                                                |
| 6 Orders, payments, delivery, bookings API            | not started |                                                                                                                                                  |            |                                                                                                                |
| 7 Inventory, purchases, expenses, reports API         | not started |                                                                                                                                                  |            |                                                                                                                |
| 8 Frontend foundation & design system                 | not started |                                                                                                                                                  |            |                                                                                                                |
| 9 Public pages                                        | not started |                                                                                                                                                  |            |                                                                                                                |
| 10 Shop, dala, program & set menu                     | not started |                                                                                                                                                  |            |                                                                                                                |
| 11 Cart, checkout, tracking, account                  | not started |                                                                                                                                                  |            |                                                                                                                |
| 12 Admin I: shell, dashboard, catalog, content        | not started |                                                                                                                                                  |            |                                                                                                                |
| 13 Admin II: orders, bookings, riders, customers      | not started |                                                                                                                                                  |            |                                                                                                                |
| 14 Admin III: cash book, accounts, inventory, reports | not started |                                                                                                                                                  |            |                                                                                                                |
| 15 Hardening, SEO, docs, deploy                       | not started |                                                                                                                                                  |            |                                                                                                                |

## Next session starts here

Phase 5 — Catalog, menus, content & media API. Merge PR #4 first, then:

```bash
cd /storage/Mrittika/Mrittika_backend && git switch main && git pull && pnpm install && pnpm docker:up
```

Phase 5 builds on the permission map (`catalog:write`, `menus:write`, `content:write`, `settings:manage`), the
audit interceptor (`@Audited`) and `PrismaService.db`. Public routes need `@Public()`. Cloudinary keys go in
`.env` before uploads. Still open for the owner: SMS provider and sender ID (production cannot start without
one), real prices and menus (`prisma/seed-data/README.md`).

The frontend copy of this file still shows Phases 2–4 as not started; it is synced when Phase 8 starts.
