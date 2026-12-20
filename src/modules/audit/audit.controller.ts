import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';

import { Permissions } from '../../common/auth/decorators.js';
import { Permission } from '../../common/auth/permissions.js';
import { ApiPaginated } from '../../common/decorators/api-paginated.decorator.js';
import type { Paginated } from '../../common/dto/paginated.js';
import type { AuditEntryDto, AuditQuery } from './audit.interface.js';
import { auditEntrySchema, auditQuerySchema } from './audit.schemas.js';
import { AuditQueryService } from './audit-query.service.js';

const ERROR = { schema: { $ref: '#/components/schemas/ErrorResponse' } };

@ApiTags('admin: audit')
@ApiBearerAuth('staff')
@ApiUnauthorizedResponse({ description: 'Missing or invalid staff token', ...ERROR })
@ApiForbiddenResponse({ description: 'Missing permission audit:read', ...ERROR })
@Controller('admin/audit')
export class AuditController {
  constructor(private readonly audit: AuditQueryService) {}

  @Get()
  @Permissions(Permission.AuditRead)
  @ApiOperation({ summary: 'Audit log, newest first, filtered by actor, entity, action and time' })
  @ApiPaginated(auditEntrySchema)
  list(@Query({ schema: auditQuerySchema }) query: AuditQuery): Promise<Paginated<AuditEntryDto>> {
    return this.audit.list(query);
  }
}
