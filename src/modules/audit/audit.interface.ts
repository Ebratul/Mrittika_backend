import type { z } from 'zod';

import type { auditEntrySchema, auditQuerySchema } from './audit.schemas.js';
import type { AuditAction, AuditEntity } from './audit-actions.js';

export interface AuditStore {
  before?: unknown;
  after?: unknown;
  entity?: AuditEntity;
  entityId?: string;
}

export type AuditQuery = z.infer<typeof auditQuerySchema>;

export type AuditEntryDto = z.infer<typeof auditEntrySchema>;

export interface AuditEntry {
  actorId: string | null;
  action: AuditAction;
  entity: AuditEntity;
  entityId: string;
  before?: unknown;
  after?: unknown;
  ip?: string | null;
  userAgent?: string | null;
}

export interface AuditedRoute {
  action: AuditAction;
  entity: AuditEntity;
}
