# Database rules

Applies to `prisma/`, `src/prisma/` and any service that queries the database. Background:
`docs/DATABASE_SCHEMA.md`, ADRs 0003–0005.

## Schema

- One file per domain in `prisma/schema/`. New models go in the domain's file under its section header.
- Ids: `String @id @default(uuid(7)) @db.Uuid`; foreign keys `@db.Uuid`.
- Money `Decimal @db.Decimal(12,2)`, stock quantities `Decimal @db.Decimal(12,3)`, counts `Int`. Never `Float`.
- Instants `@db.Timestamptz(3)`; business days (cash book date) `@db.Date`.
- Translatable text is a pair: `xxxBn String` and `xxxEn String?`.
- `createdAt` / `updatedAt` on every table (append-only logs: `createdAt` only).
- `deletedAt` (nullable `Timestamptz(3)`) when an admin can remove the record; add the model to
  `SOFT_DELETE_MODELS`.
- Every closed set is an enum. Every relation has a name and an explicit `onDelete` (Cascade only for owned
  children, SetNull for optional links, Restrict for anything money or stock depends on).
- Every foreign key column leads an index. The e2e suite checks this.
- Update `docs/DATABASE_SCHEMA.md` (model table and ERD) in the same PR. The e2e suite fails on a missing model.

## Migrations

- `pnpm db:migrate --name <snake_case>` in development; never edit a migration that has been merged.
- Indexes, including GIN trigram (`ops: raw("gin_trgm_ops")`) and partial ones (`where: raw(...)`), are declared
  in the schema, so Prisma does not drop them later.
- Check constraints go in a hand-written migration (`--create-only`, then edit), named `<Table>_<rule>_check`.
  Prisma does not track them; changing one means a new migration.
- After a migration, `prisma migrate diff --from-config-datasource --to-schema prisma/schema --exit-code` must
  report no difference (the e2e suite runs it).

## Queries

- Services use `this.prisma.db` (soft-delete filter on). `this.prisma` (bare client) is for health checks, seeds
  and maintenance.
- The filter only covers top-level reads. Add `where: { deletedAt: null }` in `include` and relation filters.
  Use `INCLUDE_DELETED` / `ONLY_DELETED` to read removed rows; delete with
  `update({ data: { deletedAt: new Date() } })`.
- Never look a row up through a partial unique (`CustomerAddress.customerId`,
  `Payment.method_trxId`). Prisma ignores the index's `WHERE`, so use `findFirst` with the full
  condition.
- Calculate money with `Prisma.Decimal` methods. `Number()` or `parseFloat` on money or quantity is a blocker.
- Multi-row writes that must agree (order + items + payments + counter) run in one `$transaction`.
- Order numbers: `UPDATE "Counter" SET value = value + 1 WHERE key = 'orderNo' RETURNING value` inside the order
  transaction.
- Never store a secret in clear text: OTP codes, tokens and passwords are hashed, and OTP codes never go into
  `Notification.payload` (OTP SMS are sent straight from the queue).
- Raw SQL only through tagged `$queryRaw` / `$executeRaw`; `$queryRawUnsafe` never takes user input.

## Seeds

- `pnpm db:seed` is reference data only, create-if-missing by natural key (`upsert` with `update: {}`). It must
  never overwrite admin edits or reset a password.
- Unknown business values go through `prisma/seed-data/placeholders.ts` and the table in
  `prisma/seed-data/README.md`. Never commit a real customer phone number, email or password.
- Demo data lives in `pnpm db:seed:demo`, which refuses `NODE_ENV=production`.
