import { Injectable } from '@nestjs/common';

import { Paginated } from '../../common/dto/paginated.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { AuditEntryDto, AuditQuery } from './audit.interface.js';

@Injectable()
export class AuditQueryService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: AuditQuery): Promise<Paginated<AuditEntryDto>> {
    const where: Prisma.AuditLogWhereInput = {
      actorId: query.actorId,
      entity: query.entity,
      entityId: query.entityId,
      action: query.action,
      createdAt: query.from || query.to ? { gte: query.from, lte: query.to } : undefined,
    };
    const [rows, total] = await Promise.all([
      this.prisma.db.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        include: { actor: { select: { id: true, name: true, email: true } } },
      }),
      this.prisma.db.auditLog.count({ where }),
    ]);
    const items = rows.map((row) => ({
      id: row.id,
      actor: row.actor,
      action: row.action,
      entity: row.entity,
      entityId: row.entityId,
      before: row.before,
      after: row.after,
      ip: row.ip,
      userAgent: row.userAgent,
      createdAt: row.createdAt.toISOString(),
    }));
    return new Paginated(items, total, query.page, query.pageSize);
  }
}
