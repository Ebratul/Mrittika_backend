import type { z } from 'zod';

import type {
  adminReviewSchema,
  albumCreateSchema,
  albumUpdateSchema,
  businessProfileSchema,
  businessProfileWriteSchema,
  galleryAlbumDetailSchema,
  galleryAlbumSchema,
  galleryImageSchema,
  heroCreateSchema,
  heroSlideSchema,
  heroUpdateSchema,
  pageSchema,
  pageWriteSchema,
  reviewPageSchema,
  reviewSchema,
  reviewSubmitSchema,
} from './content.schemas.js';

export type HeroSlideDto = z.infer<typeof heroSlideSchema>;

export type HeroCreate = z.infer<typeof heroCreateSchema>;

export type HeroUpdate = z.infer<typeof heroUpdateSchema>;

export type GalleryAlbumDto = z.infer<typeof galleryAlbumSchema>;

export type GalleryAlbumDetail = z.infer<typeof galleryAlbumDetailSchema>;

export type GalleryImageDto = z.infer<typeof galleryImageSchema>;

export type AlbumCreate = z.infer<typeof albumCreateSchema>;

export type AlbumUpdate = z.infer<typeof albumUpdateSchema>;

export type PageDto = z.infer<typeof pageSchema>;

export type PageWrite = z.infer<typeof pageWriteSchema>;

export type ReviewDto = z.infer<typeof reviewSchema>;

export type ReviewPage = z.infer<typeof reviewPageSchema>;

export type ReviewSubmit = z.infer<typeof reviewSubmitSchema>;

export type AdminReviewDto = z.infer<typeof adminReviewSchema>;

export type BusinessProfileWrite = z.infer<typeof businessProfileWriteSchema>;

export type BusinessProfileDto = z.infer<typeof businessProfileSchema>;
