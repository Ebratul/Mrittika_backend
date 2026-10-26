# Progress

Both repos keep this table in step. Phases 1 and 15 touch both repos; 2–7 are backend, 8–14 frontend.

| Phase                                                 | Status      | Branch/PR                                                                                                                                        | Date       | Notes                                                                 |
| ----------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ---------- | --------------------------------------------------------------------- |
| 1 Bootstrap, docs, Claude setup                       | done        | [Backend #1](https://github.com/muhammadMilon/Mrittika-Backend/pull/1), [Frontend #1](https://github.com/muhammadMilon/Mrittika-Frontend/pull/1) | 2026-10-27 | CI green; CodeQL skipped while private. Merge both PRs before Phase 2 |
| 2 Backend foundation                                  | not started |                                                                                                                                                  |            |                                                                       |
| 3 Database schema & seed                              | not started |                                                                                                                                                  |            | Needs answers to the open questions in business-rules.md §5           |
| 4 Auth, RBAC, users, customers                        | not started |                                                                                                                                                  |            |                                                                       |
| 5 Catalog, menus, content, media API                  | not started |                                                                                                                                                  |            |                                                                       |
| 6 Orders, payments, delivery, bookings API            | not started |                                                                                                                                                  |            |                                                                       |
| 7 Inventory, purchases, expenses, reports API         | not started |                                                                                                                                                  |            |                                                                       |
| 8 Frontend foundation & design system                 | not started |                                                                                                                                                  |            |                                                                       |
| 9 Public pages                                        | not started |                                                                                                                                                  |            |                                                                       |
| 10 Shop, dala, program & set menu                     | not started |                                                                                                                                                  |            |                                                                       |
| 11 Cart, checkout, tracking, account                  | not started |                                                                                                                                                  |            |                                                                       |
| 12 Admin I: shell, dashboard, catalog, content        | not started |                                                                                                                                                  |            |                                                                       |
| 13 Admin II: orders, bookings, riders, customers      | not started |                                                                                                                                                  |            |                                                                       |
| 14 Admin III: cash book, accounts, inventory, reports | not started |                                                                                                                                                  |            |                                                                       |
| 15 Hardening, SEO, docs, deploy                       | not started |                                                                                                                                                  |            |                                                                       |

## Next session starts here

Phase 2 — Backend foundation. Merge both Phase 1 PRs first, then:

```bash
cd /storage/Mrittika/Mrittika_backend && git switch main && git pull && claude
/phase 02
```

Answer the open questions in `docs/business-rules.md` §5 before Phase 3 (seed data).
