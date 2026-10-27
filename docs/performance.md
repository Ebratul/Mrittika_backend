# Query performance

How the heaviest list and report queries were checked before the 1.0 release, and what changed.

## Method

A local database with the reference and demo seeds plus a throwaway load (not committed): 50 000 customers,
200 000 orders spread over 14 months (all statuses, about 44 % delivered) and 200 000 audit rows. Each query
is the SQL Prisma sends for the endpoint, run with `EXPLAIN (ANALYZE, BUFFERS)` on Postgres 16 after
`ANALYZE`. Times are execution times on a developer machine; what matters is the plan shape.

## Results

| Endpoint / query                                                         | Before                                                          | After                                                     |
| ------------------------------------------------------------------------ | --------------------------------------------------------------- | --------------------------------------------------------- |
| `GET /admin/orders?q=…` (order no, phone or name fragment), page + count | Parallel seq scan, 40 ms + 48 ms                                | Bitmap OR over three trigram indexes, 1.4 ms + 1.3 ms     |
| `GET /admin/orders?status=CONFIRMED&dateField=createdAt`                 | Bitmap scan of 22 000 rows + sort, 14 ms                        | Index scan on `(status, createdAt DESC)`, 0.2 ms          |
| Same filter, count                                                       | Bitmap heap scan, 8.5 ms                                        | Index-only scan, 1.4 ms                                   |
| `GET /admin/customers?q=…` (phone or name)                               | Seq scan, 21 ms                                                 | Bitmap OR over the phone and name trigram indexes, 0.2 ms |
| `GET /admin/audit?action=<rare action>`                                  | Parallel seq scan, 14 ms                                        | Index scan on `(action, createdAt DESC)`, 0.1 ms          |
| `GET /admin/audit?action=…&from=…`, count                                | Index scan on `createdAt` + filter, 0.9 ms                      | Index-only scan, 0.3 ms                                   |
| Cash book / daily accounts (orders delivered in a day or month)          | Index scan on `deliveredAt`, 0.2 ms                             | unchanged                                                 |
| Sales report (order items of delivered orders in a range)                | `deliveredAt` index, then `OrderItem(orderId)`                  | unchanged                                                 |
| Stock statement (movements per item and day, day snapshots)              | `StockMovement(itemId, date)`, `StockDaySnapshot(itemId, date)` | unchanged                                                 |

The admin order list sorted by `createdAt` used `ORDER BY "createdAt" DESC NULLS LAST`, which no B-tree index in
Prisma's schema language can serve (Prisma cannot declare `NULLS LAST` on an index). `createdAt` is never null, so
the service now orders it plainly and the composite index applies. The default sort (`scheduledAt`, nullable)
keeps `NULLS LAST` and uses the `status` bitmap plus a top-N sort: 11 ms at 200 000 orders, which is years of
this business's volume.

## Indexes added (`20261027125849_phase15_indexes`)

- `Order(status, createdAt DESC)`
- `AuditLog(action, createdAt DESC)`
- GIN trigram: `Order.orderNo`, `Order.contactPhone`, `Order.contactName`, `Customer.name`

All are declared in `prisma/schema/*.prisma`, so `prisma migrate dev` keeps them. Trigram indexes add write cost
to every order insert; at a few hundred orders a day that is negligible.
