import { Injectable } from '@nestjs/common';

import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { AuditAction, AuditEntity } from './audit-actions.js';
import { redactForAudit } from './redact.js';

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

function json(value: unknown): Prisma.InputJsonValue | typeof Prisma.JsonNull | undefined {
  const safe = redactForAudit(value);
  if (safe === undefined) return undefined;
  return safe ?? Prisma.JsonNull;
}

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async record(entry: AuditEntry): Promise<void> {
    await this.prisma.auditLog.create({
      data: {
        actorId: entry.actorId,
        action: entry.action,
        entity: entry.entity,
        entityId: entry.entityId,
        before: json(entry.before),
        after: json(entry.after),
        ip: entry.ip ?? null,
        userAgent: entry.userAgent?.slice(0, 256) ?? null,
      },
    });
  }
}
