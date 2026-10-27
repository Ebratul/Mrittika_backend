import { Prisma } from '../generated/prisma/client.js';

/** Models with a `deletedAt` column. The e2e schema test fails if this drifts from the database. */
export const SOFT_DELETE_MODELS: ReadonlySet<Prisma.ModelName> = new Set<Prisma.ModelName>([
  'User',
  'Customer',
  'CustomerAddress',
  'Category',
  'Product',
  'ProductVariant',
  'ProductImage',
  'ProgramMenu',
  'SetMenu',
  'Payment',
  'DeliveryZone',
  'Rider',
  'RiderPayout',
  'InventoryItem',
  'Supplier',
  'Purchase',
  'SupplierPayment',
  'Expense',
  'RecurringExpense',
  'HeroSlide',
  'GalleryAlbum',
  'GalleryImage',
  'Review',
  'Page',
]);

const FILTERED_OPERATIONS: ReadonlySet<string> = new Set([
  'findUnique',
  'findUniqueOrThrow',
  'findFirst',
  'findFirstOrThrow',
  'findMany',
  'count',
  'aggregate',
  'groupBy',
]);

/**
 * Spread into a top-level `where` to read soft-deleted rows as well. Any top-level `deletedAt` key turns the
 * default filter off; Prisma drops `undefined` values, so this one matches every row.
 */
export const INCLUDE_DELETED = { deletedAt: undefined } as const;

/** Spread into a top-level `where` to read only soft-deleted rows. */
export const ONLY_DELETED = { deletedAt: { not: null } } as const;

interface QueryArgs {
  where?: Record<string, unknown>;
}

/**
 * Adds `deletedAt: null` to top-level reads of soft-deletable models unless the caller mentions `deletedAt`.
 * Only the top-level key counts: `deletedAt` inside `AND`/`OR` is combined with the default filter, and a
 * `where` built by spreading a request DTO must not carry a `deletedAt` key (even `undefined` turns the filter
 * off). Nested reads (`include`, relation filters) are not filtered: add `where: { deletedAt: null }` there.
 * Writes are untouched; soft delete is `update({ data: { deletedAt: new Date() } })`.
 */
export function liveRowsOnly<T extends QueryArgs | undefined>(
  model: string,
  operation: string,
  args: T,
): T {
  if (!SOFT_DELETE_MODELS.has(model as Prisma.ModelName) || !FILTERED_OPERATIONS.has(operation)) {
    return args;
  }
  const where = args?.where;
  if (where && 'deletedAt' in where) {
    return args;
  }
  return { ...args, where: { ...where, deletedAt: null } };
}

export const softDeleteExtension = Prisma.defineExtension({
  name: 'softDelete',
  query: {
    $allModels: {
      $allOperations({ model, operation, args, query }) {
        return query(liveRowsOnly(model, operation, args as QueryArgs | undefined) as typeof args);
      },
    },
  },
});
