import { z } from 'zod';

import { CategoryType, ProductKind, StockStatus } from '../../generated/prisma/client.js';
import { imageVariantsSchema } from '../media/media.schemas.js';
import { variantSchema } from './catalog.schemas.js';

export const adminCategorySchema = z.object({
  id: z.uuid(),
  slug: z.string(),
  type: z.enum(CategoryType),
  nameBn: z.string(),
  nameEn: z.string().nullable(),
  iconUrl: z.string().nullable(),
  imageUrl: z.string().nullable(),
  parentId: z.uuid().nullable(),
  sortOrder: z.int(),
  isActive: z.boolean(),
  productCount: z.int(),
});
export type AdminCategory = z.infer<typeof adminCategorySchema>;

export const adminImageSchema = imageVariantsSchema.extend({
  id: z.uuid(),
  storageKey: z.string(),
  alt: z.string().nullable(),
  sortOrder: z.int(),
});

export const adminProductSchema = z.object({
  id: z.uuid(),
  slug: z.string(),
  categoryId: z.uuid(),
  kind: z.enum(ProductKind),
  nameBn: z.string(),
  nameEn: z.string().nullable(),
  descriptionBn: z.string().nullable(),
  descriptionEn: z.string().nullable(),
  basePrice: z.string().nullable(),
  compareAtPrice: z.string().nullable(),
  priceFrom: z.string().nullable(),
  stockStatus: z.enum(StockStatus),
  isHot: z.boolean(),
  isFeatured: z.boolean(),
  isActive: z.boolean(),
  sortOrder: z.int(),
  minLeadHours: z.int().nullable(),
  variants: z.array(
    variantSchema.omit({ label: true }).extend({ sku: z.string(), isActive: z.boolean() }),
  ),
  components: z.array(
    z.object({
      id: z.uuid(),
      nameBn: z.string(),
      nameEn: z.string().nullable(),
      quantityText: z.string().nullable(),
    }),
  ),
  images: z.array(adminImageSchema),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type AdminProduct = z.infer<typeof adminProductSchema>;
