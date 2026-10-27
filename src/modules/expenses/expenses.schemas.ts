import { z } from 'zod';

import { moneySchema, optionalText } from '../../common/dto/fields.js';
import { paginationQuerySchema } from '../../common/dto/pagination-query.dto.js';
import {
  ExpenseCategoryCode,
  PaymentMethod,
  RecurrenceFrequency,
} from '../../generated/prisma/client.js';
import { daySchema } from '../inventory/inventory.schemas.js';

export const categorySchema = z.object({
  id: z.uuid(),
  code: z.enum(ExpenseCategoryCode),
  nameBn: z.string(),
  nameEn: z.string(),
});
export type CategoryDto = z.infer<typeof categorySchema>;

const expenseFields = {
  date: daySchema.optional().meta({ description: 'Dhaka business day; today when left out' }),
  category: z.enum(ExpenseCategoryCode),
  amount: moneySchema,
  method: z.enum(PaymentMethod).nullable().optional(),
  note: optionalText(300),
};
export const expenseCreateSchema = z.object(expenseFields).strict();
export const expenseUpdateSchema = z
  .object(expenseFields)
  .partial()
  .strict()
  .refine((body) => Object.keys(body).length > 0, 'at least one field is required');
export type ExpenseCreate = z.infer<typeof expenseCreateSchema>;
export type ExpenseUpdate = z.infer<typeof expenseUpdateSchema>;

export const expenseListQuerySchema = paginationQuerySchema.extend({
  from: daySchema.optional(),
  to: daySchema.optional(),
  category: z.enum(ExpenseCategoryCode).optional(),
});
export type ExpenseListQuery = z.infer<typeof expenseListQuerySchema>;

export const expenseSchema = z.object({
  id: z.uuid(),
  date: z.iso.date(),
  category: categorySchema,
  amount: z.string().meta({ example: '3000.00' }),
  method: z.enum(PaymentMethod).nullable(),
  note: z.string().nullable(),
  recurringExpenseId: z.uuid().nullable(),
  createdAt: z.iso.datetime(),
});
export type ExpenseDto = z.infer<typeof expenseSchema>;

const recurringFields = {
  category: z.enum(ExpenseCategoryCode),
  amount: moneySchema,
  frequency: z.enum(RecurrenceFrequency),
  startDate: daySchema,
  endDate: daySchema.nullable().optional(),
  isActive: z.boolean().optional(),
  note: optionalText(300),
};
export const recurringCreateSchema = z
  .object(recurringFields)
  .strict()
  .refine((body) => !body.endDate || body.endDate >= body.startDate, {
    message: 'endDate comes after startDate',
    path: ['endDate'],
  });
export const recurringUpdateSchema = z
  .object(recurringFields)
  .partial()
  .strict()
  .refine((body) => Object.keys(body).length > 0, 'at least one field is required');
export type RecurringCreate = z.infer<typeof recurringCreateSchema>;
export type RecurringUpdate = z.infer<typeof recurringUpdateSchema>;

export const recurringSchema = z.object({
  id: z.uuid(),
  category: categorySchema,
  amount: z.string(),
  frequency: z.enum(RecurrenceFrequency),
  startDate: z.iso.date(),
  endDate: z.iso.date().nullable(),
  isActive: z.boolean(),
  note: z.string().nullable(),
});
export type RecurringDto = z.infer<typeof recurringSchema>;

export const postQuerySchema = z.object({
  date: daySchema.optional().meta({ description: 'Day to post; today when left out' }),
});
export const postResultSchema = z.object({
  date: z.iso.date(),
  posted: z
    .int()
    .meta({ description: 'New postings; days already posted or skipped are left alone' }),
});
export type PostResult = z.infer<typeof postResultSchema>;

const payoutFields = {
  riderId: z.uuid(),
  date: daySchema.optional(),
  amount: moneySchema,
  orderId: z.uuid().nullable().optional(),
  note: optionalText(300),
};
export const payoutCreateSchema = z.object(payoutFields).strict();
export const payoutUpdateSchema = z
  .object(payoutFields)
  .partial()
  .strict()
  .refine((body) => Object.keys(body).length > 0, 'at least one field is required');
export type PayoutCreate = z.infer<typeof payoutCreateSchema>;
export type PayoutUpdate = z.infer<typeof payoutUpdateSchema>;

export const payoutListQuerySchema = paginationQuerySchema.extend({
  from: daySchema.optional(),
  to: daySchema.optional(),
  riderId: z.uuid().optional(),
});
export type PayoutListQuery = z.infer<typeof payoutListQuerySchema>;

export const payoutSchema = z.object({
  id: z.uuid(),
  rider: z.object({ id: z.uuid(), name: z.string() }),
  date: z.iso.date(),
  amount: z.string(),
  orderId: z.uuid().nullable(),
  note: z.string().nullable(),
  createdAt: z.iso.datetime(),
});
export type PayoutDto = z.infer<typeof payoutSchema>;
