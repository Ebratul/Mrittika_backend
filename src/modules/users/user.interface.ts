import type { z } from 'zod';

import type { staffSchema } from './user.mappers.js';
import type {
  staffCreatedSchema,
  staffCreateSchema,
  staffListQuerySchema,
  staffUpdateSchema,
  temporaryPasswordSchema,
} from './user.schemas.js';

export type StaffDto = z.infer<typeof staffSchema>;

export type StaffListQuery = z.infer<typeof staffListQuerySchema>;

export type StaffCreateBody = z.infer<typeof staffCreateSchema>;

export type StaffUpdateBody = z.infer<typeof staffUpdateSchema>;

export type StaffCreated = z.infer<typeof staffCreatedSchema>;

export type TemporaryPassword = z.infer<typeof temporaryPasswordSchema>;
