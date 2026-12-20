import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { z } from 'zod';

import { CurrentUser, Permissions } from '../../common/auth/decorators.js';
import { Permission } from '../../common/auth/permissions.js';
import type { StaffPrincipal } from '../../common/auth/principal.js';
import { ApiPaginated } from '../../common/decorators/api-paginated.decorator.js';
import { idParamSchema } from '../../common/dto/fields.js';
import type { Paginated } from '../../common/dto/paginated.js';
import { AuditAction, AuditEntity } from '../audit/audit-actions.js';
import { Audited } from '../audit/audited.decorator.js';
import { ApiErrors } from '../auth/api-docs.js';
import type {
  LedgerDto,
  PurchaseDto,
  PurchaseListQuery,
  PurchaseWrite,
  SupplierCreate,
  SupplierDto,
  SupplierPaymentCreate,
  SupplierPaymentDto,
  SupplierUpdate,
} from './purchase.interface.js';
import {
  ledgerSchema,
  purchaseListQuerySchema,
  purchaseSchema,
  purchaseWriteSchema,
  supplierCreateSchema,
  supplierPaymentCreateSchema,
  supplierPaymentSchema,
  supplierSchema,
  supplierUpdateSchema,
} from './purchase.schemas.js';
import { PurchasesService } from './purchase.service.js';

@ApiTags('admin: purchases')
@ApiBearerAuth('staff')
@Permissions(Permission.PurchasesWrite)
@ApiErrors([401, 'UNAUTHORIZED'], [403, 'FORBIDDEN (needs purchases:write)'])
@Controller('admin/suppliers')
export class SuppliersController {
  constructor(private readonly purchases: PurchasesService) {}

  @Get()
  @ApiOperation({ summary: 'Suppliers with what is owed to each' })
  @ApiOkResponse({ description: 'Suppliers', standardSchema: z.array(supplierSchema) })
  list(): Promise<SupplierDto[]> {
    return this.purchases.suppliers();
  }

  @Post()
  @Audited(AuditAction.SupplierCreate, AuditEntity.Supplier)
  @ApiOperation({ summary: 'Add a supplier' })
  @ApiCreatedResponse({ description: 'Created', standardSchema: supplierSchema })
  create(@Body({ schema: supplierCreateSchema }) body: SupplierCreate): Promise<SupplierDto> {
    return this.purchases.createSupplier(body);
  }

  @Get(':id')
  @ApiOperation({ summary: 'One supplier' })
  @ApiOkResponse({ description: 'Supplier', standardSchema: supplierSchema })
  @ApiErrors([404, 'NOT_FOUND'])
  get(@Param('id', { schema: idParamSchema }) id: string): Promise<SupplierDto> {
    return this.purchases.supplier(id);
  }

  @Patch(':id')
  @Audited(AuditAction.SupplierUpdate, AuditEntity.Supplier)
  @ApiOperation({ summary: 'Change a supplier' })
  @ApiOkResponse({ description: 'Updated', standardSchema: supplierSchema })
  @ApiErrors([404, 'NOT_FOUND'])
  update(
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: supplierUpdateSchema }) body: SupplierUpdate,
  ): Promise<SupplierDto> {
    return this.purchases.updateSupplier(id, body);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Audited(AuditAction.SupplierDelete, AuditEntity.Supplier)
  @ApiOperation({ summary: 'Remove a supplier with a settled ledger' })
  @ApiNoContentResponse({ description: 'Removed' })
  @ApiErrors([404, 'NOT_FOUND'], [409, 'CONFLICT: balance not settled'])
  remove(@Param('id', { schema: idParamSchema }) id: string): Promise<void> {
    return this.purchases.removeSupplier(id);
  }

  @Get(':id/ledger')
  @ApiOperation({
    summary: 'Creditor ledger',
    description:
      'Purchases add what was not paid on the spot, payments subtract; balance is the running due (business-rules §4.5).',
  })
  @ApiOkResponse({ description: 'Ledger', standardSchema: ledgerSchema })
  @ApiErrors([404, 'NOT_FOUND'])
  ledger(@Param('id', { schema: idParamSchema }) id: string): Promise<LedgerDto> {
    return this.purchases.ledger(id);
  }

  @Post(':id/payments')
  @Audited(AuditAction.SupplierPaymentAdd, AuditEntity.SupplierPayment)
  @ApiOperation({ summary: 'Pay a supplier (the cash book Creditor column)' })
  @ApiCreatedResponse({ description: 'Recorded', standardSchema: supplierPaymentSchema })
  @ApiErrors([404, 'NOT_FOUND'])
  pay(
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: supplierPaymentCreateSchema }) body: SupplierPaymentCreate,
    @CurrentUser() staff: StaffPrincipal,
  ): Promise<SupplierPaymentDto> {
    return this.purchases.addSupplierPayment(id, body, staff);
  }

  @Delete(':id/payments/:paymentId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Audited(AuditAction.SupplierPaymentDelete, AuditEntity.SupplierPayment)
  @ApiOperation({ summary: 'Remove a mistaken supplier payment' })
  @ApiNoContentResponse({ description: 'Removed' })
  @ApiErrors([404, 'NOT_FOUND'])
  removePayment(
    @Param('id', { schema: idParamSchema }) id: string,
    @Param('paymentId', { schema: idParamSchema }) paymentId: string,
  ): Promise<void> {
    return this.purchases.removeSupplierPayment(id, paymentId);
  }
}

@ApiTags('admin: purchases')
@ApiBearerAuth('staff')
@Permissions(Permission.PurchasesWrite)
@ApiErrors([401, 'UNAUTHORIZED'], [403, 'FORBIDDEN (needs purchases:write)'])
@Controller('admin/purchases')
export class PurchasesController {
  constructor(private readonly purchases: PurchasesService) {}

  @Get()
  @ApiOperation({ summary: 'Purchases by date, category or supplier' })
  @ApiPaginated(purchaseSchema)
  list(
    @Query({ schema: purchaseListQuerySchema }) query: PurchaseListQuery,
  ): Promise<Paginated<PurchaseDto>> {
    return this.purchases.list(query);
  }

  @Post()
  @Audited(AuditAction.PurchaseCreate, AuditEntity.Purchase)
  @ApiOperation({
    summary: 'Record a purchase',
    description:
      'Lines with an inventory item add PURCHASE stock movements on the purchase day. paidAmount ≤ total.',
  })
  @ApiCreatedResponse({ description: 'Recorded', standardSchema: purchaseSchema })
  @ApiErrors(
    [404, 'NOT_FOUND (supplier)'],
    [422, 'UNPROCESSABLE: unknown item, overpaid, future day'],
  )
  create(
    @Body({ schema: purchaseWriteSchema }) body: PurchaseWrite,
    @CurrentUser() staff: StaffPrincipal,
  ): Promise<PurchaseDto> {
    return this.purchases.create(body, staff);
  }

  @Get(':id')
  @ApiOperation({ summary: 'One purchase with its lines' })
  @ApiOkResponse({ description: 'Purchase', standardSchema: purchaseSchema })
  @ApiErrors([404, 'NOT_FOUND'])
  get(@Param('id', { schema: idParamSchema }) id: string): Promise<PurchaseDto> {
    return this.purchases.get(id);
  }

  @Put(':id')
  @Audited(AuditAction.PurchaseUpdate, AuditEntity.Purchase)
  @ApiOperation({
    summary: "Replace a purchase (today's only)",
    description: 'Its stock movements are replaced with it.',
  })
  @ApiOkResponse({ description: 'Updated', standardSchema: purchaseSchema })
  @ApiErrors([404, 'NOT_FOUND'], [409, 'CONFLICT: not today’s purchase'], [422, 'UNPROCESSABLE'])
  update(
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: purchaseWriteSchema }) body: PurchaseWrite,
  ): Promise<PurchaseDto> {
    return this.purchases.update(id, body);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Audited(AuditAction.PurchaseDelete, AuditEntity.Purchase)
  @ApiOperation({ summary: "Remove a purchase (today's only) and its stock movements" })
  @ApiNoContentResponse({ description: 'Removed' })
  @ApiErrors([404, 'NOT_FOUND'], [409, 'CONFLICT: not today’s purchase'])
  remove(@Param('id', { schema: idParamSchema }) id: string): Promise<void> {
    return this.purchases.remove(id);
  }
}
