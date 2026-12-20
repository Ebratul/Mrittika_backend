import { SetMetadata } from '@nestjs/common';

import type { AuditedRoute } from './audit.interface.js';
import type { AuditAction, AuditEntity } from './audit-actions.js';

export const AUDITED_KEY = 'audit:route';

/** Writes an AuditLog row after the handler succeeds (AuditInterceptor). */
export const Audited = (action: AuditAction, entity: AuditEntity): MethodDecorator =>
  SetMetadata(AUDITED_KEY, { action, entity } satisfies AuditedRoute);
