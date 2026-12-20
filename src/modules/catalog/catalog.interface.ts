import type { z } from 'zod';

import type { CategoryType } from '../../generated/prisma/client.js';
import type { adminCategorySchema, adminProductSchema } from './admin-catalog.schemas.js';
import type {
  adminProductListQuerySchema,
  bulkPriceRowSchema,
  bulkPriceSchema,
  categoryUpdateSchema,
  categoryWriteSchema,
  localeQuerySchema,
  productCardSchema,
  productCreateSchema,
  productDetailSchema,
  productListQuerySchema,
  productUpdateSchema,
} from './catalog.schemas.js';

export type AdminCategory = z.infer<typeof adminCategorySchema>;

export type AdminProduct = z.infer<typeof adminProductSchema>;

export type LocaleQuery = z.infer<typeof localeQuerySchema>;

export type ProductListQuery = z.infer<typeof productListQuerySchema>;

export type ProductCard = z.infer<typeof productCardSchema>;

export type ProductDetail = z.infer<typeof productDetailSchema>;

export interface CategoryNode {
  id: string;
  slug: string;
  type: CategoryType;
  nameBn: string;
  nameEn: string | null;
  name: string;
  iconUrl: string | null;
  imageUrl: string | null;
  productCount: number;
  children: CategoryNode[];
}

export type CategoryWrite = z.infer<typeof categoryWriteSchema>;

export type CategoryUpdate = z.infer<typeof categoryUpdateSchema>;

export type ProductCreate = z.infer<typeof productCreateSchema>;

export type ProductUpdate = z.infer<typeof productUpdateSchema>;

export type AdminProductListQuery = z.infer<typeof adminProductListQuerySchema>;

export type BulkPriceBody = z.infer<typeof bulkPriceSchema>;

export type BulkPriceRow = z.infer<typeof bulkPriceRowSchema>;
