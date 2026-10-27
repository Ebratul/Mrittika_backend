# 0003. UUIDv7 primary keys

- Status: Accepted
- Date: 2026-10-27

## Context

Every table needs a primary key. The candidates were auto-increment integers, cuid/cuid2 strings and UUIDs
(v4 random or v7 time-ordered).

- Ids appear in URLs and API responses. Sequential integers leak volumes (order count per day) and invite
  enumeration of customers and orders.
- Order numbers shown to people (`MCS-000001`) come from a separate counter, so the primary key never has to
  be human-friendly.
- Random keys (v4, cuid2) scatter inserts across the B-tree. Tables such as `Order`, `Payment`,
  `StockMovement` and `AuditLog` are append-heavy and read by date range.
- cuid strings are stored as `text` (25+ bytes, collation-aware comparisons); a Postgres `uuid` is 16 bytes and
  compares as bytes.

## Decision

Every model uses `id String @id @default(uuid(7)) @db.Uuid`. The Prisma client generates the value (Postgres 16
has no built-in `uuidv7()`), and foreign keys are `@db.Uuid` as well. Rows inserted with raw SQL must supply an
id. `Counter` and similar natural keys stay as separate unique columns, not primary keys.

## Consequences

- Ids are unguessable enough for URLs, sort roughly by creation time and keep index inserts at the right edge.
- 16-byte keys and foreign keys instead of 25+ byte strings.
- Ids leak the creation time to the millisecond. That is acceptable: `createdAt` is returned anyway.
- Moving to Postgres 18 allows `@default(dbgenerated("uuidv7()"))` if database-side generation is ever needed.
