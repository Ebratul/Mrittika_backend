import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';

import { CurrentUser, Permissions } from '../../common/auth/decorators.js';
import { Permission } from '../../common/auth/permissions.js';
import type { StaffPrincipal } from '../../common/auth/principal.js';
import { ApiPaginated } from '../../common/decorators/api-paginated.decorator.js';
import type { Paginated } from '../../common/dto/paginated.js';
import { AuditAction, AuditEntity } from '../audit/audit-actions.js';
import { Audited } from '../audit/audited.decorator.js';
import { ApiErrors } from '../auth/api-docs.js';
import type {
  StaffCreateBody,
  StaffCreated,
  StaffDto,
  StaffListQuery,
  StaffUpdateBody,
  TemporaryPassword,
} from './user.interface.js';
import { staffSchema } from './user.mappers.js';
import {
  idParamSchema,
  staffCreatedSchema,
  staffCreateSchema,
  staffListQuerySchema,
  staffUpdateSchema,
  temporaryPasswordSchema,
} from './user.schemas.js';
import { StaffService } from './user.service.js';

@ApiTags('admin: staff')
@ApiBearerAuth('staff')
@Permissions(Permission.StaffManage)
@ApiErrors(
  [401, 'UNAUTHORIZED or TOKEN_INVALID'],
  [403, 'FORBIDDEN (needs staff:manage) or MUST_CHANGE_PASSWORD'],
)
@Controller('admin/staff')
export class StaffController {
  constructor(private readonly staff: StaffService) {}

  @Get()
  @ApiOperation({ summary: 'Staff accounts, searchable by name or email' })
  @ApiPaginated(staffSchema)
  list(
    @Query({ schema: staffListQuerySchema }) query: StaffListQuery,
  ): Promise<Paginated<StaffDto>> {
    return this.staff.list(query);
  }

  @Post()
  @Audited(AuditAction.StaffCreate, AuditEntity.User)
  @ApiOperation({
    summary: 'Create a staff account',
    description:
      'Returns a temporary password once; the user must change it before doing anything else.',
  })
  @ApiCreatedResponse({ description: 'Created', standardSchema: staffCreatedSchema })
  @ApiErrors(
    [409, 'CONFLICT: email taken or rider already linked'],
    [422, 'UNPROCESSABLE: rider rules'],
  )
  create(@Body({ schema: staffCreateSchema }) body: StaffCreateBody): Promise<StaffCreated> {
    return this.staff.create(body);
  }

  @Get(':id')
  @ApiOperation({ summary: 'One staff account' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ description: 'Staff account', standardSchema: staffSchema })
  @ApiErrors([404, 'NOT_FOUND'])
  get(@Param('id', { schema: idParamSchema }) id: string): Promise<StaffDto> {
    return this.staff.get(id);
  }

  @Patch(':id')
  @Audited(AuditAction.StaffUpdate, AuditEntity.User)
  @ApiOperation({
    summary: 'Update name, phone, role or rider link',
    description: 'A role change ends current sessions.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ description: 'Updated', standardSchema: staffSchema })
  @ApiErrors(
    [404, 'NOT_FOUND'],
    [409, 'LAST_SUPER_ADMIN or rider already linked'],
    [422, 'UNPROCESSABLE: rider rules'],
  )
  update(
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: staffUpdateSchema }) body: StaffUpdateBody,
  ): Promise<StaffDto> {
    return this.staff.update(id, body);
  }

  @Post(':id/reset-password')
  @HttpCode(HttpStatus.OK)
  @Audited(AuditAction.StaffResetPassword, AuditEntity.User)
  @ApiOperation({
    summary: 'Issue a new temporary password',
    description: 'Ends every session of the account and clears a login lock.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({
    description: 'Temporary password, shown once',
    standardSchema: temporaryPasswordSchema,
  })
  @ApiErrors([404, 'NOT_FOUND'])
  resetPassword(@Param('id', { schema: idParamSchema }) id: string): Promise<TemporaryPassword> {
    return this.staff.resetPassword(id);
  }

  @Post(':id/deactivate')
  @HttpCode(HttpStatus.OK)
  @Audited(AuditAction.StaffDeactivate, AuditEntity.User)
  @ApiOperation({
    summary: 'Deactivate an account',
    description: 'Ends every session immediately.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ description: 'Deactivated', standardSchema: staffSchema })
  @ApiErrors([404, 'NOT_FOUND'], [409, 'CONFLICT (own account) or LAST_SUPER_ADMIN'])
  deactivate(
    @Param('id', { schema: idParamSchema }) id: string,
    @CurrentUser() actor: StaffPrincipal,
  ): Promise<StaffDto> {
    return this.staff.deactivate(id, actor);
  }

  @Post(':id/activate')
  @HttpCode(HttpStatus.OK)
  @Audited(AuditAction.StaffActivate, AuditEntity.User)
  @ApiOperation({ summary: 'Reactivate an account' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ description: 'Active again', standardSchema: staffSchema })
  @ApiErrors([404, 'NOT_FOUND'])
  activate(@Param('id', { schema: idParamSchema }) id: string): Promise<StaffDto> {
    return this.staff.activate(id);
  }
}
