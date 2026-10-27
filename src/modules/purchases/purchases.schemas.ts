import { z } from 'zod';

import { moneySchema, optionalText, positiveMoneySchema } from '../../common/dto/fields.js';
import { paginationQuerySchema } from '../../common/dto/pagination-query.dto.js';
import { bdPhoneSchema } from '../../common/phone/bd-phone.js';
import { PaymentMethod, PurchaseCategory } from '../../generated/prisma/client.js';
import { daySchema, quantitySchema } from '../inventory/inventory.schemas.js';

const supplierFields = {
  name: z.string().trim().min(2).max(120).meta({ example: 'Karim Poultry' }),
  phone: bdPhoneSchema.nullable().optional(),
  notes: optionalText(500),
  isActive: z.boolean().optional(),
};
export const supplierCreateSchema = z.object(supplierFields).strict();
export const supplierUpdateSchema = z
  .object(supplierFields)
  .partial()
  .strict()
  .refine((body) => Object.keys(body).length > 0, 'at least one field is required');
export type SupplierCreate = z.infer<typeof supplierCreateSchema>;
export type SupplierUpdate = z.infer<typeof supplierUpdateSchema>;

export const supplierSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  phone: z.string().nullable(),
  notes: z.string().nullable(),
  isActive: z.boolean(),
  due: z.string().meta({ description: 'Σ(total − paidAmount) − Σ payments', example: '3500.00' }),
});
export type SupplierDto = z.infer<typeof supplierSchema>;

export const supplierPaymentCreateSchema = z
  .object({
    date: daySchema.optional(),
    amount: positiveMoneySchema,
    method: z.enum(PaymentMethod),
    note: optionalText(300),
  })
  .strict();
export type SupplierPaymentCreate = z.infer<typeof supplierPaymentCreateSchema>;

export const supplierPaymentSchema = z.object({
  id: z.uuid(),
  supplierId: z.uuid(),
  date: z.iso.date(),
  amount: z.string(),
  method: z.enum(PaymentMethod),
  note: z.string().nullable(),
  createdAt: z.iso.datetime(),
});
export type SupplierPaymentDto = z.infer<typeof supplierPaymentSchema>;

export const ledgerSchema = z.object({
  supplier: supplierSchema,
  entries: z.array(
    z.object({
      date: z.iso.date(),
      kind: z.enum(['purchase', 'payment']),
      id: z.uuid(),
      description: z.string(),
      amount: z
        .string()
        .meta({ description: 'Purchases: total − paid on the spot; payments: amount paid' }),
      balance: z.string().meta({ description: 'Running due after this entry' }),
    }),
  ),
});
export type LedgerDto = z.infer<typeof ledgerSchema>;

const lineSchema = z
  .object({
    itemId: z.uuid().optional(),
    description: z.string().trim().min(2).max(200).optional().meta({ example: 'গ্যাস সিলিন্ডার' }),
    quantity: quantitySchema.refine(
      (value) => !/^0+(\.0+)?$/.test(value),
      'must be more than zero',
    ),
    unitCost: moneySchema,
  })
  .strict()
  .refine((line) => Boolean(line.itemId) !== Boolean(line.description), {
    message: 'give either an inventory item or a description',
  });

export const purchaseWriteSchema = z
  .object({
    date: daySchema.optional().meta({ description: 'Dhaka business day; today when left out' }),
    supplierId: z.uuid().nullable().optional(),
    category: z.enum(PurchaseCategory),
    lines: z.array(lineSchema).min(1).max(100),
    paidAmount: moneySchema.meta({ description: 'Paid on the spot (the cash book Bazar column)' }),
    note: optionalText(500),
  })
  .strict();
export type PurchaseWrite = z.infer<typeof purchaseWriteSchema>;

export const purchaseListQuerySchema = paginationQuerySchema.extend({
  from: daySchema.optional(),
  to: daySchema.optional(),
  category: z.enum(PurchaseCategory).optional(),
  supplierId: z.uuid().optional(),
});
export type PurchaseListQuery = z.infer<typeof purchaseListQuerySchema>;

export const purchaseSchema = z.object({
  id: z.uuid(),
  date: z.iso.date(),
  category: z.enum(PurchaseCategory),
  supplier: z.object({ id: z.uuid(), name: z.string() }).nullable(),
  total: z.string(),
  paidAmount: z.string(),
  due: z.string(),
  note: z.string().nullable(),
  editable: z
    .boolean()
    .meta({ description: 'Only on its own Dhaka day; later corrections are stock adjustments' }),
  lines: z.array(
    z.object({
      id: z.uuid(),
      itemId: z.uuid().nullable(),
      itemNameBn: z.string().nullable(),
      description: z.string().nullable(),
      quantity: z.string(),
      unitCost: z.string(),
      lineTotal: z.string(),
    }),
  ),
  createdAt: z.iso.datetime(),
});
export type PurchaseDto = z.infer<typeof purchaseSchema>;
