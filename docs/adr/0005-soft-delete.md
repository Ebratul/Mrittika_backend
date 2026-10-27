# 0005. Soft delete through a Prisma client extension

- Status: Accepted
- Date: 2026-10-27

## Context

Admins remove catalog items, zones, riders, suppliers, content and mistaken money entries. Hard deletes would
break history (an order line pointing at a removed variant, a cash book day missing a payment without a trace)
and make mistakes unrecoverable. Some records are never removed: orders and bookings are cancelled, stock is
corrected with ADJUSTMENT movements, and logs are append-only.

Options considered: a `deletedAt` column filtered in every query by hand; database views or row-level security;
a Prisma client extension that adds the filter.

## Decision

- Removable records have `deletedAt DateTime?` (the list is in `docs/DATABASE_SCHEMA.md`). Removing one sets
  `deletedAt`; restoring clears it.
- `src/prisma/soft-delete.extension.ts` adds `deletedAt: null` to top-level `findUnique*`, `findFirst*`,
  `findMany`, `count`, `aggregate` and `groupBy` on those models, unless the `where` mentions `deletedAt`
  (`INCLUDE_DELETED`, `ONLY_DELETED`). `PrismaService.db` is the extended client; services use it.
- The bare client (`PrismaService` itself) sees every row. Seeds, the health check and maintenance jobs use it.
- Hard deletes stay possible for owned children (`onDelete: Cascade`) and expired tokens/OTPs.

## Consequences

- Default reads cannot show removed rows by accident, and the filter lives in one place with a unit test.
- Nested reads (`include`, relation filters) are not filtered; services must add `where: { deletedAt: null }`
  there. Code review checks this.
- Unique keys include removed rows, so re-creating a removed slug, phone or email means restoring the old row.
- The model list in the extension is checked against the database's `deletedAt` columns in the e2e suite.
