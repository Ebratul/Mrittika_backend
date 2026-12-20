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

export const expenseListQuerySchema = paginationQuerySchema.extend({
  from: daySchema.optional(),
  to: daySchema.optional(),
  category: z.enum(ExpenseCategoryCode).optional(),
});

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

export const postQuerySchema = z.object({
  date: daySchema.optional().meta({ description: 'Day to post; today when left out' }),
});
export const postResultSchema = z.object({
  date: z.iso.date(),
  posted: z
    .int()
    .meta({ description: 'New postings; days already posted or skipped are left alone' }),
});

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

export const payoutListQuerySchema = paginationQuerySchema.extend({
  from: daySchema.optional(),
  to: daySchema.optional(),
  riderId: z.uuid().optional(),
});

export const payoutSchema = z.object({
  id: z.uuid(),
  rider: z.object({ id: z.uuid(), name: z.string() }),
  date: z.iso.date(),
  amount: z.string(),
  orderId: z.uuid().nullable(),
  note: z.string().nullable(),
  createdAt: z.iso.datetime(),
});
