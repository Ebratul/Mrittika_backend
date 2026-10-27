import { z } from 'zod';

import { moneySchema, optionalText, slugSchema } from '../../common/dto/fields.js';
import { PurchaseCategory, StockMovementType, StockUnit } from '../../generated/prisma/client.js';

export const daySchema = z.iso.date().meta({ example: '2026-10-25' });

/** Stock quantities: up to three decimals (kg to the gram), as decimal strings. */
export const quantitySchema = z
  .string()
  .regex(/^\d{1,9}(\.\d{1,3})?$/, 'a quantity such as 12 or 11.700')
  .meta({ example: '160.000' });
export const signedQuantitySchema = z
  .string()
  .regex(/^-?\d{1,9}(\.\d{1,3})?$/, 'a quantity such as 2 or -0.500')
  .refine((value) => !/^-?0+(\.0+)?$/.test(value), 'must not be zero')
  .meta({ example: '-0.500' });

const itemFields = {
  nameBn: z.string().trim().min(1).max(120).meta({ example: 'চিকেন রোস্ট' }),
  nameEn: z.string().trim().min(1).max(120).meta({ example: 'Chicken Roast' }),
  unit: z.enum(StockUnit),
  unitCost: moneySchema.meta({ description: "The sheet's MRP", example: '42.50' }),
  reorderLevel: quantitySchema.nullable().optional(),
  category: z.enum(PurchaseCategory),
  isActive: z.boolean().optional(),
};
export const itemCreateSchema = z.object({ ...itemFields, slug: slugSchema.optional() }).strict();
export const itemUpdateSchema = z
  .object(itemFields)
  .partial()
  .strict()
  .refine((body) => Object.keys(body).length > 0, 'at least one field is required');
export type ItemCreate = z.infer<typeof itemCreateSchema>;
export type ItemUpdate = z.infer<typeof itemUpdateSchema>;

export const itemListQuerySchema = z.object({
  category: z.enum(PurchaseCategory).optional(),
  includeInactive: z.enum(['true', 'false']).default('false'),
});

export const itemSchema = z.object({
  id: z.uuid(),
  slug: z.string(),
  nameBn: z.string(),
  nameEn: z.string(),
  unit: z.enum(StockUnit),
  unitCost: z.string(),
  reorderLevel: z.string().nullable(),
  category: z.enum(PurchaseCategory),
  isActive: z.boolean(),
});
export type ItemDto = z.infer<typeof itemSchema>;

export const MANUAL_MOVEMENT_TYPES = [
  StockMovementType.OPENING,
  StockMovementType.CONSUMPTION,
  StockMovementType.WASTE,
  StockMovementType.ADJUSTMENT,
] as const;

export const movementCreateSchema = z
  .object({
    itemId: z.uuid(),
    date: daySchema.optional().meta({ description: 'Dhaka business day; today when left out' }),
    type: z
      .enum(MANUAL_MOVEMENT_TYPES)
      .meta({ description: 'PURCHASE rows come from purchases only' }),
    quantity: signedQuantitySchema.meta({
      description:
        'A positive amount; ADJUSTMENT may be negative. Consumption and waste are stored negative.',
    }),
    note: optionalText(300),
  })
  .strict()
  .refine((body) => body.type === StockMovementType.ADJUSTMENT || !body.quantity.startsWith('-'), {
    message: 'only an adjustment can be negative',
    path: ['quantity'],
  })
  .refine((body) => body.type !== StockMovementType.ADJUSTMENT || Boolean(body.note?.trim()), {
    message: 'an adjustment needs a reason',
    path: ['note'],
  });
export type MovementCreate = z.infer<typeof movementCreateSchema>;

export const movementListQuerySchema = z.object({
  date: daySchema.optional(),
  itemId: z.uuid().optional(),
});

export const movementSchema = z.object({
  id: z.uuid(),
  itemId: z.uuid(),
  itemNameBn: z.string(),
  date: z.iso.date(),
  type: z.enum(StockMovementType),
  quantity: z.string().meta({ example: '-63.000' }),
  unitCost: z.string(),
  note: z.string().nullable(),
  purchaseId: z.uuid().nullable(),
  createdBy: z.object({ id: z.uuid(), name: z.string() }).nullable(),
  createdAt: z.iso.datetime(),
});
export type MovementDto = z.infer<typeof movementSchema>;

export const statementQuerySchema = z.object({
  date: daySchema.optional().meta({ description: 'Dhaka business day; today when left out' }),
});

const qty = z.string().meta({ example: '110.000' });
const value = z.string().meta({ example: '4675.00' });

export const statementRowSchema = z.object({
  itemId: z.uuid(),
  nameBn: z.string(),
  nameEn: z.string(),
  unit: z.enum(StockUnit),
  category: z.enum(PurchaseCategory),
  unitCost: z.string(),
  opening: qty,
  purchase: qty,
  total: qty,
  consumption: qty,
  waste: qty,
  adjustment: qty,
  closing: qty,
  openingValue: value,
  purchaseValue: value,
  consumptionValue: value,
  closingValue: value,
  reorderLevel: z.string().nullable(),
  lowStock: z.boolean(),
});
export type StatementRow = z.infer<typeof statementRowSchema>;

export const statementSchema = z.object({
  date: z.iso.date(),
  rows: z.array(statementRowSchema),
  totals: z.object({
    openingValue: value,
    purchaseValue: value,
    consumptionValue: value,
    closingValue: value,
  }),
});
export type StatementDto = z.infer<typeof statementSchema>;
