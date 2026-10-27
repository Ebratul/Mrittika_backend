import { z } from 'zod';

import { paginationQuerySchema } from '../../common/dto/pagination-query.dto.js';

export const auditQuerySchema = paginationQuerySchema
  .extend({
    actorId: z.uuid().optional(),
    entity: z.string().max(64).optional(),
    entityId: z.string().max(64).optional(),
    action: z.string().max(64).optional(),
    from: z.iso.datetime({ offset: true }).optional(),
    to: z.iso.datetime({ offset: true }).optional(),
  })
  .strict();

export type AuditQuery = z.infer<typeof auditQuerySchema>;

export const auditEntrySchema = z.object({
  id: z.uuid(),
  actor: z.object({ id: z.uuid(), name: z.string(), email: z.string() }).nullable(),
  action: z.string().meta({ example: 'staff.deactivate' }),
  entity: z.string().meta({ example: 'User' }),
  entityId: z.string(),
  before: z.unknown().nullable(),
  after: z.unknown().nullable(),
  ip: z.string().nullable(),
  userAgent: z.string().nullable(),
  createdAt: z.iso.datetime(),
});

export type AuditEntryDto = z.infer<typeof auditEntrySchema>;
