# Progress

Both repos keep this table in step. Phases 1 and 15 touch both repos; 2–7 are backend, 8–14 frontend.

| Phase                                                 | Status      | Branch/PR                                                                                                                                        | Date       | Notes                                                                                                                         |
| ----------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ---------- | ----------------------------------------------------------------------------------------------------------------------------- |
| 1 Bootstrap, docs, tooling                            | done        | [Backend #1](https://github.com/muhammadMilon/Mrittika-Backend/pull/1), [Frontend #1](https://github.com/muhammadMilon/Mrittika-Frontend/pull/1) | 2026-10-27 | CI green; CodeQL skipped while private. Merge both PRs before Phase 2                                                         |
| 2 Backend foundation                                  | done        | [Backend #2](https://github.com/muhammadMilon/Mrittika-Backend/pull/2)                                                                           | 2026-10-27 | Squash-merged with Phase 3 as 8192700. Vitest and native Zod validation replace Jest and nestjs-zod (ADR 0001)                |
| 3 Database schema & seed                              | done        | [Backend #3](https://github.com/muhammadMilon/Mrittika-Backend/pull/3) (in #2)                                                                   | 2026-10-27 | 42 models, 3 migrations, idempotent seed with flagged placeholders (prisma/seed-data/README.md)                               |
| 4 Auth, RBAC, users, customers                        | done        | [Backend #4](https://github.com/muhammadMilon/Mrittika-Backend/pull/4)                                                                           | 2026-10-27 | 27 endpoints; staff + customer auth, RBAC map, audit; SMS provider still open (console only)                                  |
| 5 Catalog, menus, content, media API                  | done        | [Backend #5](https://github.com/muhammadMilon/Mrittika-Backend/pull/5)                                                                           | 2026-10-27 | 84 endpoints; self-hosted MinIO media (ADR 0009); cache tags for the website                                                  |
| 6 Orders, payments, delivery, bookings API            | done        | [Backend #6](https://github.com/muhammadMilon/Mrittika-Backend/pull/6)                                                                           | 2026-10-27 | 36 endpoints; checkout, state machine, payments, bookings, BullMQ notifications, Chromium PDFs (ADR 0010)                     |
| 7 Inventory, purchases, expenses, reports API         | done        | [Backend #7](https://github.com/muhammadMilon/Mrittika-Backend/pull/7)                                                                           | 2026-10-27 | Stock, purchases, creditors, expenses, cash book / daily accounts / stock sheet in xlsx and PDF, dashboard; importer deferred |
| 8 Frontend foundation & design system                 | not started |                                                                                                                                                  |            |                                                                                                                               |
| 9 Public pages                                        | not started |                                                                                                                                                  |            |                                                                                                                               |
| 10 Shop, dala, program & set menu                     | not started |                                                                                                                                                  |            |                                                                                                                               |
| 11 Cart, checkout, tracking, account                  | not started |                                                                                                                                                  |            |                                                                                                                               |
| 12 Admin I: shell, dashboard, catalog, content        | not started |                                                                                                                                                  |            |                                                                                                                               |
| 13 Admin II: orders, bookings, riders, customers      | not started |                                                                                                                                                  |            |                                                                                                                               |
| 14 Admin III: cash book, accounts, inventory, reports | not started |                                                                                                                                                  |            |                                                                                                                               |
| 15 Hardening, SEO, docs, deploy                       | not started |                                                                                                                                                  |            |                                                                                                                               |

## Backend support for website phases

- Phase 11: customer wishlist endpoints (`/customers/me/wishlist`, merge on sign-in) and the `mcs_staff` /
  `mcs_customer` session hint cookies for the website's route protection.

## Next session starts here

Phase 8 — Frontend foundation & design system (`../Mrittika_frontend`). The backend contract for Phases 8–10 is
`docs/api/openapi.json`; media URLs come from `MEDIA_PUBLIC_BASE_URL` (ADR 0009).

Open for the owner: SMS and email providers, real prices and menus, KITCHEN preparing orders, MANAGER stock entry
and booking advances, the cash book's colours and bKash-out reading, whether Sale includes DC and Net subtracts
rider payouts. Follow-up: the Excel importer (`reports:import`).

The frontend copy of this file still shows Phases 2–4 as not started; it is synced when Phase 8 starts.
