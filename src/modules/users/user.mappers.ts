import { z } from 'zod';

import { permissionsFor } from '../../common/auth/permissions.js';
import { type User, UserRole } from '../../generated/prisma/client.js';
import type { StaffDto } from './user.interface.js';

export const staffSchema = z.object({
  id: z.uuid(),
  email: z.email().meta({ example: 'manager@mrittika.example' }),
  name: z.string().meta({ example: 'রহিম উদ্দিন' }),
  phone: z.string().nullable(),
  role: z.enum(UserRole),
  permissions: z.array(z.string()).meta({ example: ['customers:read', 'orders:write'] }),
  isActive: z.boolean(),
  riderId: z.uuid().nullable(),
  mustChangePassword: z.boolean(),
  lastLoginAt: z.iso.datetime().nullable(),
  lockedUntil: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
});

/** The only shape a staff account leaves the API in: never the hash or the counters. */
export function toStaffDto(user: User): StaffDto {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    phone: user.phone,
    role: user.role,
    permissions: permissionsFor(user.role),
    isActive: user.isActive,
    riderId: user.riderId,
    mustChangePassword: user.mustChangePassword,
    lastLoginAt: user.lastLoginAt?.toISOString() ?? null,
    lockedUntil: user.lockedUntil?.toISOString() ?? null,
    createdAt: user.createdAt.toISOString(),
  };
}
