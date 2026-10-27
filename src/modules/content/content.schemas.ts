import { z } from 'zod';

import {
  optionalText,
  publicPageSchema,
  slugSchema,
  textBn,
  textEn,
  urlSchema,
} from '../../common/dto/fields.js';
import { paginationQuerySchema } from '../../common/dto/pagination-query.dto.js';
import { localeSchema } from '../../common/i18n/locale.js';
import { bdPhoneSchema } from '../../common/phone/bd-phone.js';
import { imageVariantsSchema } from '../media/media.schemas.js';

// ─── Hero slides ─────────────────────────────────────────────────────────────────────────────────

export const heroSlideSchema = z.object({
  id: z.uuid(),
  titleBn: z.string().meta({ example: 'ঘরোয়া স্বাদের ডালা, আপনার অনুষ্ঠানে' }),
  titleEn: z.string().nullable(),
  title: z.string(),
  subtitleBn: z.string().nullable(),
  subtitleEn: z.string().nullable(),
  subtitle: z.string().nullable(),
  image: imageVariantsSchema.nullable().meta({ description: 'Null until an image is uploaded' }),
  ctaLabelBn: z.string().nullable().meta({ example: 'অর্ডার করুন' }),
  ctaLabelEn: z.string().nullable(),
  ctaLabel: z.string().nullable(),
  ctaHref: z.string().nullable().meta({ example: '/shop' }),
  sortOrder: z.int(),
  isActive: z.boolean(),
});
export type HeroSlideDto = z.infer<typeof heroSlideSchema>;

const ctaHref = z
  .string()
  .max(300)
  // "//host" and "/\host" are off-site links in browsers, so a site path may not start with them.
  .regex(/^(\/(?![/\\])[^\s]*|https:\/\/[^\s]+)$/, 'a site path such as /shop or an https URL');

const heroFields = {
  titleBn: textBn(160),
  titleEn: textEn(160),
  subtitleBn: optionalText(300),
  subtitleEn: optionalText(300),
  ctaLabelBn: optionalText(40),
  ctaLabelEn: optionalText(40),
  ctaHref: ctaHref.nullable().optional(),
  isActive: z.boolean().optional(),
};
export const heroCreateSchema = z.object(heroFields).strict();
export const heroUpdateSchema = z
  .object(heroFields)
  .partial()
  .strict()
  .refine((body) => Object.keys(body).length > 0, 'at least one field is required');
export type HeroCreate = z.infer<typeof heroCreateSchema>;
export type HeroUpdate = z.infer<typeof heroUpdateSchema>;

// ─── Gallery ─────────────────────────────────────────────────────────────────────────────────────

export const galleryImageSchema = imageVariantsSchema.extend({
  id: z.uuid(),
  captionBn: z.string().nullable(),
  captionEn: z.string().nullable(),
  caption: z.string().nullable(),
  sortOrder: z.int(),
});
export const galleryAlbumSchema = z.object({
  id: z.uuid(),
  slug: z.string().meta({ example: 'wedding-2026' }),
  titleBn: z.string().meta({ example: 'বিয়ের অনুষ্ঠান' }),
  titleEn: z.string().nullable(),
  title: z.string(),
  descriptionBn: z.string().nullable(),
  descriptionEn: z.string().nullable(),
  description: z.string().nullable(),
  coverImageUrl: z.string().nullable(),
  imageCount: z.int(),
  sortOrder: z.int(),
  isActive: z.boolean(),
});
export const galleryAlbumDetailSchema = galleryAlbumSchema.extend({
  images: z.array(galleryImageSchema),
});
export type GalleryAlbumDto = z.infer<typeof galleryAlbumSchema>;
export type GalleryAlbumDetail = z.infer<typeof galleryAlbumDetailSchema>;
export type GalleryImageDto = z.infer<typeof galleryImageSchema>;

const albumFields = {
  titleBn: textBn(120),
  titleEn: textEn(120),
  descriptionBn: optionalText(1000),
  descriptionEn: optionalText(1000),
  coverImageUrl: urlSchema.nullable().optional(),
  isActive: z.boolean().optional(),
};
export const albumCreateSchema = z.object({ ...albumFields, slug: slugSchema.optional() }).strict();
export const albumUpdateSchema = z
  .object({ ...albumFields, slug: slugSchema.optional(), regenerateSlug: z.boolean().optional() })
  .partial()
  .strict()
  .refine((body) => Object.keys(body).length > 0, 'at least one field is required');
export type AlbumCreate = z.infer<typeof albumCreateSchema>;
export type AlbumUpdate = z.infer<typeof albumUpdateSchema>;
export const galleryImageCreateSchema = z
  .object({ captionBn: optionalText(200), captionEn: optionalText(200) })
  .strict();
export const galleryImageUpdateSchema = z
  .object({ captionBn: optionalText(200), captionEn: optionalText(200) })
  .strict();

// ─── Pages ───────────────────────────────────────────────────────────────────────────────────────

export const pageSchema = z.object({
  slug: z.string().meta({ example: 'about' }),
  titleBn: z.string().meta({ example: 'আমাদের সম্পর্কে' }),
  titleEn: z.string().nullable(),
  title: z.string(),
  bodyBn: z.string(),
  bodyEn: z.string().nullable(),
  body: z.string().meta({ description: 'Markdown' }),
  updatedAt: z.iso.datetime(),
});
export type PageDto = z.infer<typeof pageSchema>;
export const pageWriteSchema = z
  .object({
    titleBn: textBn(160),
    titleEn: textEn(160),
    bodyBn: textBn(50_000),
    bodyEn: optionalText(50_000),
  })
  .strict();
export type PageWrite = z.infer<typeof pageWriteSchema>;

// ─── Reviews ─────────────────────────────────────────────────────────────────────────────────────

export const reviewListQuerySchema = publicPageSchema.extend({ locale: localeSchema }).strict();
export const reviewSchema = z.object({
  id: z.uuid(),
  name: z.string().meta({ example: 'রাশেদা' }),
  rating: z.int().min(1).max(5).meta({ example: 5 }),
  text: z.string().meta({ example: 'খাবার গরম আর সময়মতো পেয়েছি।' }),
  createdAt: z.iso.datetime(),
});
export const reviewSummarySchema = z.object({
  average: z.string().nullable().meta({ example: '4.6' }),
  count: z.int(),
  distribution: z.object({ 1: z.int(), 2: z.int(), 3: z.int(), 4: z.int(), 5: z.int() }),
});
export const reviewPageSchema = z.object({
  data: z.array(reviewSchema),
  meta: z.object({ page: z.int(), pageSize: z.int(), total: z.int(), totalPages: z.int() }),
  summary: reviewSummarySchema,
});
export type ReviewDto = z.infer<typeof reviewSchema>;
export type ReviewPage = z.infer<typeof reviewPageSchema>;

export const reviewSubmitSchema = z
  .object({
    name: z.string().trim().min(2).max(60).meta({ example: 'রাশেদা' }),
    phone: bdPhoneSchema.optional(),
    rating: z.int().min(1).max(5),
    text: z.string().trim().min(10).max(1000).meta({ example: 'খাবার গরম আর সময়মতো পেয়েছি।' }),
    website: z
      .string()
      .max(200)
      .optional()
      .meta({ description: 'Leave empty. Hidden field that only bots fill in' }),
  })
  .strict();
export type ReviewSubmit = z.infer<typeof reviewSubmitSchema>;
export const reviewSubmittedSchema = z.object({
  message: z.string().meta({ example: 'Thank you. Your review will appear after approval.' }),
});

export const adminReviewQuerySchema = paginationQuerySchema
  .extend({ status: z.enum(['pending', 'approved', 'all']).default('pending') })
  .strict();
export const adminReviewSchema = reviewSchema.extend({
  phone: z.string().nullable(),
  isApproved: z.boolean(),
  approvedAt: z.iso.datetime().nullable(),
  orderId: z.uuid().nullable(),
});
export type AdminReviewDto = z.infer<typeof adminReviewSchema>;

// ─── Business profile ────────────────────────────────────────────────────────────────────────────

const SOCIAL_PLATFORMS = ['facebook', 'instagram', 'youtube', 'tiktok', 'whatsapp'] as const;

export const businessProfileWriteSchema = z
  .object({
    nameBn: textBn(120),
    nameEn: textBn(120),
    taglineBn: optionalText(200),
    taglineEn: optionalText(200),
    ownerName: optionalText(120),
    photoUrl: urlSchema.nullable().optional(),
    addressBn: textBn(300),
    addressEn: optionalText(300),
    phones: z.array(bdPhoneSchema).max(5),
    whatsapp: bdPhoneSchema.nullable().optional(),
    email: z.email().max(254).nullable().optional(),
    mapUrl: urlSchema.nullable().optional(),
    social: z.partialRecord(z.enum(SOCIAL_PLATFORMS), urlSchema),
    stats: z
      .object({
        yearsInBusiness: z.int().min(0).max(200).optional(),
        eventsServed: z.int().min(0).optional(),
        customersServed: z.int().min(0).optional(),
        dishesOnMenu: z.int().min(0).optional(),
      })
      .strict(),
  })
  .strict();
export type BusinessProfileWrite = z.infer<typeof businessProfileWriteSchema>;

export const businessProfileSchema = businessProfileWriteSchema.extend({
  name: z.string(),
  tagline: z.string().nullable(),
  address: z.string(),
  updatedAt: z.iso.datetime(),
});
export type BusinessProfileDto = z.infer<typeof businessProfileSchema>;
