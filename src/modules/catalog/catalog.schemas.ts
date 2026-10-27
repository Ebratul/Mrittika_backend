import { z } from 'zod';

import { DALA_PERSON_COUNTS } from '../../common/dala.js';
import {
  booleanQuery,
  moneySchema,
  optionalText,
  publicPageSchema,
  signedMoneySchema,
  slugSchema,
  textBn,
  textEn,
  urlSchema,
} from '../../common/dto/fields.js';
import { paginationQuerySchema } from '../../common/dto/pagination-query.dto.js';
import { localeSchema } from '../../common/i18n/locale.js';
import { CategoryType, ProductKind, StockStatus } from '../../generated/prisma/client.js';
import { imageVariantsSchema } from '../media/media.schemas.js';
import { BULK_PRICE_MODES, ROUNDING_STEPS } from './price.js';

export const PRODUCT_SORTS = ['default', 'price_asc', 'price_desc', 'newest', 'popular'] as const;

// ─── Public queries ──────────────────────────────────────────────────────────────────────────────

export const localeQuerySchema = z.object({ locale: localeSchema }).strict();
export type LocaleQuery = z.infer<typeof localeQuerySchema>;

export const productListQuerySchema = publicPageSchema
  .extend({
    locale: localeSchema,
    category: slugSchema
      .optional()
      .meta({ description: 'Category slug; includes its sub-categories', example: 'dala' }),
    kind: z.enum(ProductKind).optional(),
    persons: z.coerce
      .number()
      .pipe(z.literal([...DALA_PERSON_COUNTS]))
      .optional()
      .meta({ description: 'Only dalas offered for this many persons', example: 6 }),
    priceMin: moneySchema.optional(),
    priceMax: moneySchema.optional(),
    inStock: booleanQuery.optional(),
    isHot: booleanQuery.optional(),
    isFeatured: booleanQuery.optional(),
    q: z.string().trim().min(1).max(100).optional().meta({ example: 'বিফ' }),
    sort: z.enum(PRODUCT_SORTS).default('default'),
  })
  .strict();
export type ProductListQuery = z.infer<typeof productListQuerySchema>;

// ─── Public responses ────────────────────────────────────────────────────────────────────────────

const imageSchema = imageVariantsSchema.extend({ id: z.uuid(), alt: z.string().nullable() });

const categoryRefSchema = z.object({
  id: z.uuid(),
  slug: z.string().meta({ example: 'dala' }),
  nameBn: z.string().meta({ example: 'ডালা' }),
  nameEn: z.string().nullable().meta({ example: 'Dala' }),
  name: z.string().meta({ example: 'ডালা' }),
});

export const variantSchema = z.object({
  id: z.uuid(),
  persons: z.int().meta({ example: 6 }),
  labelBn: z.string().meta({ example: '৬ জনের' }),
  labelEn: z.string().nullable().meta({ example: '6 persons' }),
  label: z.string().meta({ example: '৬ জনের' }),
  price: z.string().meta({ example: '3000.00' }),
});

export const productCardSchema = z.object({
  id: z.uuid(),
  slug: z.string().meta({ example: 'beef-shahi-dala' }),
  kind: z.enum(ProductKind),
  nameBn: z.string().meta({ example: 'বিফ শাহী ডালা' }),
  nameEn: z.string().nullable().meta({ example: 'Beef Shahi Dala' }),
  name: z.string().meta({ example: 'বিফ শাহী ডালা' }),
  priceFrom: z.string().nullable().meta({ example: '1000.00' }),
  compareAtPrice: z.string().nullable(),
  stockStatus: z.enum(StockStatus),
  isHot: z.boolean(),
  isFeatured: z.boolean(),
  image: imageSchema.nullable(),
  variants: z.array(variantSchema),
  category: categoryRefSchema,
});
export type ProductCard = z.infer<typeof productCardSchema>;

export const productDetailSchema = productCardSchema.extend({
  descriptionBn: z.string().nullable(),
  descriptionEn: z.string().nullable(),
  description: z.string().nullable(),
  basePrice: z.string().nullable(),
  minLeadHours: z.int().nullable(),
  images: z.array(imageSchema),
  components: z.array(
    z.object({
      nameBn: z.string().meta({ example: 'চিকেন রোস্ট' }),
      nameEn: z.string().nullable(),
      name: z.string(),
      quantityText: z.string().nullable().meta({ example: '২ পিস' }),
    }),
  ),
  related: z.array(productCardSchema),
});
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

const categoryNodeBase = z.object({
  id: z.uuid(),
  slug: z.string().meta({ example: 'chicken-items' }),
  type: z.enum(CategoryType),
  nameBn: z.string().meta({ example: 'চিকেন আইটেম' }),
  nameEn: z.string().nullable().meta({ example: 'Chicken Items' }),
  name: z.string(),
  iconUrl: z.string().nullable(),
  imageUrl: z.string().nullable(),
  productCount: z.int().meta({ example: 3 }),
});
export const categoryTreeSchema = z.array(
  categoryNodeBase.extend({
    children: z.array(categoryNodeBase.extend({ children: z.array(z.never()) })),
  }),
);

// ─── Admin ───────────────────────────────────────────────────────────────────────────────────────

export const categoryWriteSchema = z
  .object({
    nameBn: textBn(80).meta({ example: 'চিকেন আইটেম' }),
    nameEn: textEn(80),
    type: z.enum(CategoryType),
    slug: slugSchema.optional(),
    regenerateSlug: z.boolean().optional(),
    iconUrl: urlSchema.nullable().optional(),
    imageUrl: urlSchema.nullable().optional(),
    parentId: z.uuid().nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .strict();
export const categoryUpdateSchema = categoryWriteSchema.partial().strict();
export type CategoryWrite = z.infer<typeof categoryWriteSchema>;
export type CategoryUpdate = z.infer<typeof categoryUpdateSchema>;

export const categoryReorderSchema = z
  .object({ parentId: z.uuid().nullable(), ids: z.array(z.uuid()).min(1).max(200) })
  .strict();

const variantWriteSchema = z
  .object({
    persons: z.literal([...DALA_PERSON_COUNTS]).meta({
      description: 'Identifies the variant: an existing person count is updated, a new one created',
    }),
    labelBn: textBn(40).optional(),
    labelEn: textEn(40),
    price: moneySchema,
    sku: z
      .string()
      .trim()
      .regex(/^[A-Z0-9-]{3,60}$/, 'uppercase letters, digits and dashes')
      .optional(),
    isActive: z.boolean().optional(),
  })
  .strict();

const componentWriteSchema = z
  .object({ nameBn: textBn(120), nameEn: textEn(120), quantityText: optionalText(40) })
  .strict();

const productFields = {
  categoryId: z.uuid(),
  kind: z.enum(ProductKind),
  nameBn: textBn(120).meta({ example: 'বিফ শাহী ডালা' }),
  nameEn: textEn(120),
  descriptionBn: optionalText(4000),
  descriptionEn: optionalText(4000),
  basePrice: moneySchema.nullable().optional(),
  compareAtPrice: moneySchema.nullable().optional(),
  stockStatus: z.enum(StockStatus).optional(),
  isHot: z.boolean().optional(),
  isFeatured: z.boolean().optional(),
  isActive: z.boolean().optional(),
  minLeadHours: z.int().min(0).max(720).nullable().optional(),
  slug: slugSchema.optional(),
  variants: z
    .array(variantWriteSchema)
    .max(DALA_PERSON_COUNTS.length)
    .refine(
      (list) => new Set(list.map((v) => v.persons)).size === list.length,
      'one variant per person count',
    )
    .optional(),
  components: z.array(componentWriteSchema).max(50).optional(),
};

export const productCreateSchema = z.object(productFields).strict();
export const productUpdateSchema = z
  .object({ ...productFields, regenerateSlug: z.boolean().optional() })
  .partial()
  .strict()
  .refine((body) => Object.keys(body).length > 0, 'at least one field is required');
export type ProductCreate = z.infer<typeof productCreateSchema>;
export type ProductUpdate = z.infer<typeof productUpdateSchema>;

export const adminProductListQuerySchema = paginationQuerySchema
  .extend({
    q: z.string().trim().min(1).max(100).optional(),
    categoryId: z.uuid().optional(),
    kind: z.enum(ProductKind).optional(),
    isActive: booleanQuery.optional(),
    stockStatus: z.enum(StockStatus).optional(),
  })
  .strict();
export type AdminProductListQuery = z.infer<typeof adminProductListQuerySchema>;

export const stockStatusSchema = z.object({ stockStatus: z.enum(StockStatus) }).strict();

export const productReorderSchema = z
  .object({ categoryId: z.uuid(), ids: z.array(z.uuid()).min(1).max(500) })
  .strict();

export const bulkPriceSchema = z
  .object({
    scope: z
      .object({
        productIds: z.array(z.uuid()).min(1).max(500).optional(),
        categoryId: z.uuid().optional(),
        kind: z.enum(ProductKind).optional(),
      })
      .strict()
      .refine((scope) => Object.keys(scope).length > 0, 'choose products, a category or a kind'),
    mode: z.enum(BULK_PRICE_MODES),
    value: signedMoneySchema.meta({
      description: 'Percent (mode percent) or taka (mode fixed)',
      example: '10',
    }),
    roundTo: z.literal([...ROUNDING_STEPS]).optional(),
  })
  .strict()
  .refine(
    (body) => body.mode !== 'percent' || (Number(body.value) >= -90 && Number(body.value) <= 500),
    {
      message: 'percent must be between -90 and 500',
      path: ['value'],
    },
  );
export type BulkPriceBody = z.infer<typeof bulkPriceSchema>;

export const bulkPriceRowSchema = z.object({
  productId: z.uuid(),
  productName: z.string(),
  variantId: z.uuid().nullable(),
  persons: z.int().nullable(),
  oldPrice: z.string(),
  newPrice: z.string(),
});
export type BulkPriceRow = z.infer<typeof bulkPriceRowSchema>;

export const imageUploadFieldsSchema = z.object({ alt: optionalText(200) }).strict();
export const imageUpdateSchema = z.object({ alt: optionalText(200) }).strict();
