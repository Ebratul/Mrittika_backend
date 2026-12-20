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
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';

import { Permissions } from '../../common/auth/decorators.js';
import { Permission } from '../../common/auth/permissions.js';
import { ApiPaginated } from '../../common/decorators/api-paginated.decorator.js';
import type { Paginated } from '../../common/dto/paginated.js';
import { AuditAction, AuditEntity } from '../audit/audit-actions.js';
import { Audited } from '../audit/audited.decorator.js';
import { ApiErrors } from '../auth/api-docs.js';
import type {
  BlockBody,
  CustomerAdminUpdateBody,
  CustomerDetailDto,
  CustomerListQuery,
  CustomerSummaryDto,
} from './customer.interface.js';
import {
  blockSchema,
  customerAdminUpdateSchema,
  customerDetailSchema,
  customerListQuerySchema,
  customerSummarySchema,
  idParamSchema,
} from './customer.schemas.js';
import { CustomersService } from './customer.service.js';

@ApiTags('admin: customers')
@ApiBearerAuth('staff')
@ApiErrors([401, 'UNAUTHORIZED or TOKEN_INVALID'], [403, 'FORBIDDEN or MUST_CHANGE_PASSWORD'])
@Controller('admin/customers')
export class AdminCustomersController {
  constructor(private readonly customers: CustomersService) {}

  @Get()
  @Permissions(Permission.CustomersRead)
  @ApiOperation({ summary: 'Search customers by phone fragment or name' })
  @ApiPaginated(customerSummarySchema)
  search(
    @Query({ schema: customerListQuerySchema }) query: CustomerListQuery,
  ): Promise<Paginated<CustomerSummaryDto>> {
    return this.customers.search(query);
  }

  @Get(':id')
  @Permissions(Permission.CustomersRead)
  @ApiOperation({ summary: 'Customer with addresses, notes and order count' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ description: 'Customer', standardSchema: customerDetailSchema })
  @ApiErrors([404, 'NOT_FOUND'])
  detail(@Param('id', { schema: idParamSchema }) id: string): Promise<CustomerDetailDto> {
    return this.customers.detail(id);
  }

  @Patch(':id')
  @Permissions(Permission.CustomersWrite)
  @Audited(AuditAction.CustomerUpdate, AuditEntity.Customer)
  @ApiOperation({ summary: 'Update name, email or internal notes' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ description: 'Updated', standardSchema: customerDetailSchema })
  @ApiErrors([404, 'NOT_FOUND'])
  update(
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: customerAdminUpdateSchema }) body: CustomerAdminUpdateBody,
  ): Promise<CustomerDetailDto> {
    return this.customers.adminUpdate(id, body);
  }

  @Post(':id/block')
  @HttpCode(HttpStatus.OK)
  @Permissions(Permission.CustomersWrite)
  @Audited(AuditAction.CustomerBlock, AuditEntity.Customer)
  @ApiOperation({
    summary: 'Block sign-in',
    description: 'Ends every session of the customer immediately.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ description: 'Blocked', standardSchema: customerDetailSchema })
  @ApiErrors([404, 'NOT_FOUND'])
  block(
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: blockSchema }) body: BlockBody,
  ): Promise<CustomerDetailDto> {
    return this.customers.block(id, body.reason);
  }

  @Post(':id/unblock')
  @HttpCode(HttpStatus.OK)
  @Permissions(Permission.CustomersWrite)
  @Audited(AuditAction.CustomerUnblock, AuditEntity.Customer)
  @ApiOperation({ summary: 'Allow sign-in again' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ description: 'Unblocked', standardSchema: customerDetailSchema })
  @ApiErrors([404, 'NOT_FOUND'])
  unblock(@Param('id', { schema: idParamSchema }) id: string): Promise<CustomerDetailDto> {
    return this.customers.unblock(id);
  }
}
