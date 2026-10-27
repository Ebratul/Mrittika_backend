import { z } from 'zod';

import { paginationQuerySchema } from '../../common/dto/pagination-query.dto.js';
import { bdPhoneSchema } from '../../common/phone/bd-phone.js';
import { UserRole } from '../../generated/prisma/client.js';
import { staffSchema } from './staff.dto.js';

const booleanQuery = z.enum(['true', 'false']).transform((value) => value === 'true');

export const staffListQuerySchema = paginationQuerySchema
  .extend({
    q: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .optional()
      .meta({ description: 'Part of the name or email' }),
    role: z.enum(UserRole).optional(),
    isActive: booleanQuery.optional(),
  })
  .strict();
export type StaffListQuery = z.infer<typeof staffListQuerySchema>;

export const staffCreateSchema = z
  .object({
    email: z.email().max(254).meta({ example: 'kitchen@mrittika.example' }),
    name: z.string().trim().min(1).max(100).meta({ example: 'সালমা বেগম' }),
    phone: bdPhoneSchema.optional(),
    role: z.enum(UserRole),
    riderId: z
      .uuid()
      .optional()
      .meta({ description: 'Required for role RIDER, not allowed otherwise' }),
  })
  .strict();
export type StaffCreateBody = z.infer<typeof staffCreateSchema>;

export const staffUpdateSchema = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    phone: bdPhoneSchema.nullable().optional(),
    role: z.enum(UserRole).optional(),
    riderId: z.uuid().nullable().optional(),
  })
  .strict()
  .refine((body) => Object.keys(body).length > 0, 'at least one field is required');
export type StaffUpdateBody = z.infer<typeof staffUpdateSchema>;

export const staffCreatedSchema = z.object({
  user: staffSchema,
  temporaryPassword: z.string().meta({
    description: 'Shown once; the user must change it at first sign-in',
    example: 'kH7mPq2rXw9sTb4n',
  }),
});
export type StaffCreated = z.infer<typeof staffCreatedSchema>;

export const temporaryPasswordSchema = z.object({ temporaryPassword: z.string() });
export type TemporaryPassword = z.infer<typeof temporaryPasswordSchema>;

export const idParamSchema = z.uuid();
