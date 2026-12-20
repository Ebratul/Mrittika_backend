import type { z } from 'zod';

import type {
  categorySchema,
  expenseCreateSchema,
  expenseListQuerySchema,
  expenseSchema,
  expenseUpdateSchema,
  payoutCreateSchema,
  payoutListQuerySchema,
  payoutSchema,
  payoutUpdateSchema,
  postResultSchema,
  recurringCreateSchema,
  recurringSchema,
  recurringUpdateSchema,
} from './expense.schemas.js';

export type CategoryDto = z.infer<typeof categorySchema>;

export type ExpenseCreate = z.infer<typeof expenseCreateSchema>;

export type ExpenseUpdate = z.infer<typeof expenseUpdateSchema>;

export type ExpenseListQuery = z.infer<typeof expenseListQuerySchema>;

export type ExpenseDto = z.infer<typeof expenseSchema>;

export type RecurringCreate = z.infer<typeof recurringCreateSchema>;

export type RecurringUpdate = z.infer<typeof recurringUpdateSchema>;

export type RecurringDto = z.infer<typeof recurringSchema>;

export type PostResult = z.infer<typeof postResultSchema>;

export type PayoutCreate = z.infer<typeof payoutCreateSchema>;

export type PayoutUpdate = z.infer<typeof payoutUpdateSchema>;

export type PayoutListQuery = z.infer<typeof payoutListQuerySchema>;

export type PayoutDto = z.infer<typeof payoutSchema>;
