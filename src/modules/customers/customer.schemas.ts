import { z } from 'zod';

import { paginationQuerySchema } from '../../common/dto/pagination-query.dto.js';

const booleanQuery = z.enum(['true', 'false']).transform((value) => value === 'true');

export const zoneRefSchema = z.object({
  id: z.uuid(),
  nameBn: z.string().meta({ example: 'হালিশহর' }),
  nameEn: z.string().nullable().meta({ example: 'Halishahar' }),
});

export const addressSchema = z.object({
  id: z.uuid(),
  label: z.string().nullable().meta({ example: 'বাসা' }),
  addressLine: z.string().meta({ example: 'বাড়ি ১২, রোড ৩, ব্লক বি' }),
  landmark: z.string().nullable().meta({ example: 'বড় মসজিদের পাশে' }),
  isDefault: z.boolean(),
  zone: zoneRefSchema,
});

export const profileSchema = z.object({
  id: z.uuid(),
  phone: z.string().meta({ example: '01712345678' }),
  name: z.string().nullable().meta({ example: 'করিম' }),
  email: z.string().nullable(),
  addresses: z.array(addressSchema),
});

export const profileUpdateSchema = z
  .object({
    name: z.string().trim().min(1).max(100).nullable().optional(),
    email: z.email().max(254).nullable().optional(),
  })
  .strict()
  .refine((body) => Object.keys(body).length > 0, 'at least one field is required');

const addressFields = {
  label: z.string().trim().min(1).max(40).nullable().optional(),
  zoneId: z.uuid(),
  addressLine: z.string().trim().min(5).max(300),
  landmark: z.string().trim().min(1).max(200).nullable().optional(),
  isDefault: z.boolean().optional(),
};

export const addressCreateSchema = z.object(addressFields).strict();

export const addressUpdateSchema = z
  .object({
    ...addressFields,
    zoneId: addressFields.zoneId.optional(),
    addressLine: addressFields.addressLine.optional(),
  })
  .strict()
  .refine((body) => Object.keys(body).length > 0, 'at least one field is required');

export const customerSummarySchema = z.object({
  id: z.uuid(),
  phone: z.string(),
  name: z.string().nullable(),
  email: z.string().nullable(),
  isBlocked: z.boolean(),
  lastLoginAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
});

export const customerDetailSchema = customerSummarySchema.extend({
  notes: z.string().nullable(),
  orderCount: z.int(),
  addresses: z.array(addressSchema),
});

export const customerListQuerySchema = paginationQuerySchema
  .extend({
    q: z
      .string()
      .trim()
      .min(2)
      .max(100)
      .optional()
      .meta({ description: 'Part of the phone number (Bangla digits allowed) or the name' }),
    isBlocked: booleanQuery.optional(),
  })
  .strict();

export const customerAdminUpdateSchema = z
  .object({
    name: z.string().trim().min(1).max(100).nullable().optional(),
    email: z.email().max(254).nullable().optional(),
    notes: z.string().trim().max(2000).nullable().optional(),
  })
  .strict()
  .refine((body) => Object.keys(body).length > 0, 'at least one field is required');

export const blockSchema = z
  .object({ reason: z.string().trim().min(3).max(500).meta({ example: 'বারবার ভুয়া অর্ডার' }) })
  .strict();

export const idParamSchema = z.uuid();

export const WISHLIST_MERGE_MAX = 100;

export const wishlistMergeSchema = z
  .object({
    productIds: z
      .array(z.uuid())
      .max(WISHLIST_MERGE_MAX)
      .meta({
        description: 'Product ids saved on the device; unknown or hidden products are skipped',
        example: ['01970000-0000-7000-8000-000000000001'],
      }),
  })
  .strict();
