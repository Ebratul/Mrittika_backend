import type { z } from 'zod';

import type {
  addressCreateSchema,
  addressSchema,
  addressUpdateSchema,
  blockSchema,
  customerAdminUpdateSchema,
  customerDetailSchema,
  customerListQuerySchema,
  customerSummarySchema,
  profileSchema,
  profileUpdateSchema,
  wishlistMergeSchema,
} from './customer.schemas.js';

export type AddressDto = z.infer<typeof addressSchema>;

export type ProfileDto = z.infer<typeof profileSchema>;

export type ProfileUpdateBody = z.infer<typeof profileUpdateSchema>;

export type AddressCreateBody = z.infer<typeof addressCreateSchema>;

export type AddressUpdateBody = z.infer<typeof addressUpdateSchema>;

export type CustomerSummaryDto = z.infer<typeof customerSummarySchema>;

export type CustomerDetailDto = z.infer<typeof customerDetailSchema>;

export type CustomerListQuery = z.infer<typeof customerListQuerySchema>;

export type CustomerAdminUpdateBody = z.infer<typeof customerAdminUpdateSchema>;

export type BlockBody = z.infer<typeof blockSchema>;

export type WishlistMergeBody = z.infer<typeof wishlistMergeSchema>;
