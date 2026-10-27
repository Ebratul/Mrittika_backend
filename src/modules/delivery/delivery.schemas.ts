import { z } from 'zod';

import { moneySchema, optionalText, slugSchema, textBn, textEn } from '../../common/dto/fields.js';
import { bdPhoneSchema } from '../../common/phone/bd-phone.js';

export const zoneSchema = z.object({
  id: z.uuid(),
  slug: z.string().meta({ example: 'halishahar' }),
  nameBn: z.string().meta({ example: 'হালিশহর' }),
  nameEn: z.string().nullable().meta({ example: 'Halishahar' }),
  name: z.string(),
  suggestedCharge: z
    .string()
    .meta({ description: 'A hint only; the order’s charge is set by staff', example: '150.00' }),
  isActive: z.boolean(),
  sortOrder: z.int(),
});
export type ZoneDto = z.infer<typeof zoneSchema>;

const zoneFields = {
  nameBn: textBn(80),
  nameEn: textEn(80),
  suggestedCharge: moneySchema,
  isActive: z.boolean().optional(),
};
export const zoneCreateSchema = z.object({ ...zoneFields, slug: slugSchema.optional() }).strict();
export const zoneUpdateSchema = z
  .object({ ...zoneFields, slug: slugSchema.optional() })
  .partial()
  .strict()
  .refine((body) => Object.keys(body).length > 0, 'at least one field is required');
export type ZoneCreate = z.infer<typeof zoneCreateSchema>;
export type ZoneUpdate = z.infer<typeof zoneUpdateSchema>;

export const riderSchema = z.object({
  id: z.uuid(),
  name: z.string().meta({ example: 'Rifat' }),
  phone: z.string().nullable(),
  isActive: z.boolean(),
  notes: z.string().nullable(),
  hasAccount: z.boolean(),
});
export type RiderDto = z.infer<typeof riderSchema>;

const riderFields = {
  name: z.string().trim().min(2).max(60),
  phone: bdPhoneSchema.nullable().optional(),
  isActive: z.boolean().optional(),
  notes: optionalText(500),
};
export const riderCreateSchema = z.object(riderFields).strict();
export const riderUpdateSchema = z
  .object(riderFields)
  .partial()
  .strict()
  .refine((body) => Object.keys(body).length > 0, 'at least one field is required');
export type RiderCreate = z.infer<typeof riderCreateSchema>;
export type RiderUpdate = z.infer<typeof riderUpdateSchema>;
