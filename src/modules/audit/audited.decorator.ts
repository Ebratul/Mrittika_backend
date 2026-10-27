import { SetMetadata } from '@nestjs/common';

import type { AuditAction, AuditEntity } from './audit-actions.js';

export const AUDITED_KEY = 'audit:route';

export interface AuditedRoute {
  action: AuditAction;
  entity: AuditEntity;
}

/** Writes an AuditLog row after the handler succeeds (AuditInterceptor). */
export const Audited = (action: AuditAction, entity: AuditEntity): MethodDecorator =>
  SetMetadata(AUDITED_KEY, { action, entity } satisfies AuditedRoute);
