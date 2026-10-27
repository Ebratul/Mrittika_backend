import { z } from 'zod';

// 9/12/18/24 match the shop's "show N" picker; 50 is for admin tables.
const PAGE_SIZES = [9, 12, 18, 24, 50] as const;

export const paginationQuerySchema = z.object({
  // Caps OFFSET so a client cannot force a full scan.
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce
    .number()
    .pipe(z.literal([...PAGE_SIZES]))
    .default(12),
});

export type PaginationQuery = z.infer<typeof paginationQuerySchema>;

export const paginationMetaSchema = z.object({
  page: z.int(),
  pageSize: z.int(),
  total: z.int(),
  totalPages: z.int(),
});
