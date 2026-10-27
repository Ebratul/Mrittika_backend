import { z } from 'zod';

import {
  moneySchema,
  optionalText,
  slugSchema,
  textBn,
  textEn,
  urlSchema,
} from '../../common/dto/fields.js';
import { ProgramTier } from '../../generated/prisma/client.js';

const itemSchema = z.object({
  id: z.uuid(),
  nameBn: z.string().meta({ example: 'কাচ্চি বিরিয়ানি' }),
  nameEn: z.string().nullable().meta({ example: 'Kachchi Biryani' }),
  name: z.string(),
  sortOrder: z.int(),
});

export const programMenuSchema = z.object({
  id: z.uuid(),
  tier: z.enum(ProgramTier),
  nameBn: z.string().meta({ example: 'বেসিক প্রোগ্রাম ম্যানু' }),
  nameEn: z.string().nullable(),
  name: z.string(),
  descriptionBn: z.string().nullable(),
  descriptionEn: z.string().nullable(),
  description: z.string().nullable(),
  perHeadPrice: z.string().meta({ example: '500.00' }),
  minGuests: z.int().meta({ example: 50 }),
  isActive: z.boolean(),
  sortOrder: z.int(),
  items: z.array(itemSchema),
});
export type ProgramMenuDto = z.infer<typeof programMenuSchema>;

export const setMenuSchema = z.object({
  id: z.uuid(),
  slug: z.string().meta({ example: 'set-menu-1' }),
  nameBn: z.string().meta({ example: 'সেট ম্যানু ১' }),
  nameEn: z.string().nullable(),
  name: z.string(),
  descriptionBn: z.string().nullable(),
  descriptionEn: z.string().nullable(),
  description: z.string().nullable(),
  pricePerPerson: z.string().meta({ example: '500.00' }),
  minQty: z.int().meta({ example: 10 }),
  imageUrl: z.string().nullable(),
  isActive: z.boolean(),
  sortOrder: z.int(),
  items: z.array(itemSchema),
});
export type SetMenuDto = z.infer<typeof setMenuSchema>;

const itemWriteSchema = z.object({ nameBn: textBn(120), nameEn: textEn(120) }).strict();

const menuCommon = {
  nameBn: textBn(120),
  nameEn: textEn(120),
  descriptionBn: optionalText(2000),
  descriptionEn: optionalText(2000),
  isActive: z.boolean().optional(),
  items: z
    .array(itemWriteSchema)
    .max(60)
    .optional()
    .meta({ description: 'Replaces the whole list when sent' }),
};

export const programMenuWriteSchema = z
  .object({
    ...menuCommon,
    tier: z.enum(ProgramTier),
    perHeadPrice: moneySchema,
    minGuests: z.int().min(1).max(10_000),
  })
  .strict();
export const programMenuUpdateSchema = programMenuWriteSchema
  .partial()
  .strict()
  .refine((body) => Object.keys(body).length > 0, 'at least one field is required');
export type ProgramMenuWrite = z.infer<typeof programMenuWriteSchema>;
export type ProgramMenuUpdate = z.infer<typeof programMenuUpdateSchema>;

export const setMenuWriteSchema = z
  .object({
    ...menuCommon,
    slug: slugSchema.optional(),
    pricePerPerson: moneySchema,
    minQty: z.int().min(1).max(10_000),
    imageUrl: urlSchema.nullable().optional(),
  })
  .strict();
export const setMenuUpdateSchema = setMenuWriteSchema
  .extend({ regenerateSlug: z.boolean().optional() })
  .partial()
  .strict()
  .refine((body) => Object.keys(body).length > 0, 'at least one field is required');
export type SetMenuWrite = z.infer<typeof setMenuWriteSchema>;
export type SetMenuUpdate = z.infer<typeof setMenuUpdateSchema>;
