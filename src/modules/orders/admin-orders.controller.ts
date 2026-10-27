import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Query,
  StreamableFile,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger';
import { z } from 'zod';

import { CurrentUser, Permissions } from '../../common/auth/decorators.js';
import { Permission } from '../../common/auth/permissions.js';
import type { StaffPrincipal } from '../../common/auth/principal.js';
import { ApiPaginated } from '../../common/decorators/api-paginated.decorator.js';
import { idParamSchema } from '../../common/dto/fields.js';
import type { Paginated } from '../../common/dto/paginated.js';
import { OrderStatus } from '../../generated/prisma/client.js';
import { AuditAction, AuditEntity } from '../audit/audit-actions.js';
import { Audited } from '../audit/audited.decorator.js';
import { ApiErrors } from '../auth/api-docs.js';
import { DocumentsService } from '../documents/documents.service.js';
import { OrderLifecycleService } from './order-lifecycle.service.js';
import {
  type AdminOrderCreate,
  adminOrderCreateSchema,
  type AdminOrderDto,
  type AdminOrderExportQuery,
  adminOrderExportQuerySchema,
  type AdminOrderListItem,
  adminOrderListItemSchema,
  type AdminOrderListQuery,
  adminOrderListQuerySchema,
  adminOrderSchema,
  cancelSchema,
  type ChargesBody,
  chargesSchema,
  itemsUpdateSchema,
  type PaymentCreate,
  paymentCreateSchema,
  type PaymentDto,
  paymentSchema,
  type RefundBody,
  refundSchema,
  riderAssignSchema,
  type StatusChangeBody,
  statusChangeSchema,
  type StatusCounts,
  statusCountsSchema,
} from './orders.schemas.js';
import { OrdersService } from './orders.service.js';
import { PaymentsService } from './payments.service.js';
import { pdfFile } from './pdf-response.js';

const NOT_FOUND: [number, string] = [404, 'NOT_FOUND'];
const CLOSED: [number, string] = [409, 'CONFLICT: delivered or cancelled'];

@ApiTags('admin: orders')
@ApiBearerAuth('staff')
@ApiErrors([401, 'UNAUTHORIZED'], [403, 'FORBIDDEN (needs orders:read)'])
@Permissions(Permission.OrdersRead)
@Controller('admin/orders')
export class AdminOrdersReadController {
  constructor(
    private readonly orders: OrdersService,
    private readonly documents: DocumentsService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Orders with filters',
    description:
      'from/to are Dhaka days on dateField (scheduledAt by default). q matches order number, phone or name.',
  })
  @ApiPaginated(adminOrderListItemSchema)
  list(
    @Query({ schema: adminOrderListQuerySchema }) query: AdminOrderListQuery,
  ): Promise<Paginated<AdminOrderListItem>> {
    return this.orders.list(query);
  }

  @Get('counts')
  @ApiOperation({
    summary: 'Orders per status for the same filters',
    description: 'The status filter is ignored.',
  })
  @ApiOkResponse({ description: 'Counts', standardSchema: statusCountsSchema })
  counts(
    @Query({ schema: adminOrderExportQuerySchema }) query: AdminOrderExportQuery,
  ): Promise<StatusCounts> {
    return this.orders.counts(query);
  }

  @Get('export.csv')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="orders.csv"')
  @ApiProduces('text/csv')
  @ApiOperation({ summary: 'Orders as CSV (UTF-8 with BOM, at most 5,000 rows)' })
  @ApiOkResponse({ description: 'CSV' })
  exportCsv(
    @Query({ schema: adminOrderExportQuerySchema }) query: AdminOrderExportQuery,
  ): Promise<string> {
    return this.orders.exportCsv(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'One order with lines, payments, history and a WhatsApp link' })
  @ApiOkResponse({ description: 'Order', standardSchema: adminOrderSchema })
  @ApiErrors(NOT_FOUND)
  get(@Param('id', { schema: idParamSchema }) id: string): Promise<AdminOrderDto> {
    return this.orders.detail(id);
  }

  @Get(':id/invoice.pdf')
  @ApiProduces('application/pdf')
  @ApiOperation({ summary: 'Cash memo as PDF' })
  @ApiOkResponse({ description: 'PDF' })
  @ApiErrors(NOT_FOUND, [503, 'PDF_UNAVAILABLE'])
  async invoice(@Param('id', { schema: idParamSchema }) id: string): Promise<StreamableFile> {
    const row = await this.orders.detailRow(id);
    return pdfFile(await this.documents.invoice(row, 'staff'), row.orderNo);
  }

  @Get(':id/kitchen-ticket.pdf')
  @ApiProduces('application/pdf')
  @ApiOperation({ summary: 'Kitchen ticket as PDF (no prices)' })
  @ApiOkResponse({ description: 'PDF' })
  @ApiErrors(NOT_FOUND, [503, 'PDF_UNAVAILABLE'])
  async kitchenTicket(@Param('id', { schema: idParamSchema }) id: string): Promise<StreamableFile> {
    const row = await this.orders.kitchenRow(id);
    return pdfFile(await this.documents.kitchenTicket(row), `${row.orderNo}-kitchen`);
  }
}

@ApiTags('admin: orders')
@ApiBearerAuth('staff')
@ApiErrors([401, 'UNAUTHORIZED'], [403, 'FORBIDDEN (needs orders:write)'])
@Permissions(Permission.OrdersWrite)
@Controller('admin/orders')
export class AdminOrdersWriteController {
  constructor(
    private readonly orders: OrdersService,
    private readonly lifecycle: OrderLifecycleService,
  ) {}

  @Post()
  @Audited(AuditAction.OrderCreate, AuditEntity.Order)
  @ApiOperation({
    summary: 'Enter a phone or WhatsApp order',
    description:
      'Priced like checkout. No lead-time check: staff decide on short notice. deliveryCharge may be set at once.',
  })
  @ApiCreatedResponse({ description: 'Created', standardSchema: adminOrderSchema })
  @ApiErrors([422, 'ITEM_UNAVAILABLE or UNPROCESSABLE (zone)'])
  create(
    @Body({ schema: adminOrderCreateSchema }) body: AdminOrderCreate,
    @CurrentUser() staff: StaffPrincipal,
  ): Promise<AdminOrderDto> {
    return this.orders.create(body, staff);
  }

  @Put(':id/items')
  @Audited(AuditAction.OrderItemsUpdate, AuditEntity.Order)
  @ApiOperation({
    summary: 'Replace the lines (PENDING_CONFIRMATION only); re-priced from the catalog',
  })
  @ApiOkResponse({ description: 'Updated', standardSchema: adminOrderSchema })
  @ApiErrors(NOT_FOUND, [409, 'CONFLICT: no longer pending'], [422, 'ITEM_UNAVAILABLE'])
  items(
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: itemsUpdateSchema }) body: z.infer<typeof itemsUpdateSchema>,
  ): Promise<AdminOrderDto> {
    return this.orders.replaceItems(id, body.items);
  }

  @Patch(':id/charges')
  @Audited(AuditAction.OrderChargesUpdate, AuditEntity.Order)
  @ApiOperation({
    summary: 'Set the delivery charge and/or discount',
    description:
      'The detail shows the zone suggestedCharge as a hint. total = subtotal − discount + deliveryCharge.',
  })
  @ApiOkResponse({ description: 'Updated', standardSchema: adminOrderSchema })
  @ApiErrors(NOT_FOUND, CLOSED, [422, 'UNPROCESSABLE: discount larger than the order'])
  charges(
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: chargesSchema }) body: ChargesBody,
  ): Promise<AdminOrderDto> {
    return this.orders.setCharges(id, body);
  }

  @Put(':id/rider')
  @Audited(AuditAction.OrderRiderAssign, AuditEntity.Order)
  @ApiOperation({ summary: 'Assign a rider' })
  @ApiOkResponse({ description: 'Updated', standardSchema: adminOrderSchema })
  @ApiErrors(NOT_FOUND, CLOSED, [422, 'UNPROCESSABLE: inactive rider'])
  assignRider(
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: riderAssignSchema }) body: z.infer<typeof riderAssignSchema>,
  ): Promise<AdminOrderDto> {
    return this.orders.assignRider(id, body.riderId);
  }

  @Delete(':id/rider')
  @Audited(AuditAction.OrderRiderUnassign, AuditEntity.Order)
  @ApiOperation({ summary: 'Unassign the rider (not once out for delivery)' })
  @ApiOkResponse({ description: 'Updated', standardSchema: adminOrderSchema })
  @ApiErrors(NOT_FOUND, [409, 'CONFLICT'])
  unassignRider(@Param('id', { schema: idParamSchema }) id: string): Promise<AdminOrderDto> {
    return this.orders.unassignRider(id);
  }

  @Post(':id/status')
  @HttpCode(HttpStatus.OK)
  @Audited(AuditAction.OrderStatusChange, AuditEntity.Order)
  @ApiOperation({
    summary: 'Move the order forward',
    description:
      'PENDING_CONFIRMATION → CONFIRMED (delivery charge set) → PREPARING → OUT_FOR_DELIVERY (rider assigned) → DELIVERED. Use /cancel to cancel.',
  })
  @ApiOkResponse({ description: 'Updated', standardSchema: adminOrderSchema })
  @ApiErrors(
    NOT_FOUND,
    [409, 'ILLEGAL_TRANSITION (details.allowed)'],
    [422, 'DELIVERY_CHARGE_REQUIRED or RIDER_REQUIRED'],
  )
  async status(
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: statusChangeSchema }) body: StatusChangeBody,
    @CurrentUser() staff: StaffPrincipal,
  ): Promise<AdminOrderDto> {
    await this.lifecycle.transition(
      id,
      body.to,
      { userId: staff.id, role: staff.role, riderId: null },
      body.note ?? null,
    );
    return this.orders.detail(id);
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @Audited(AuditAction.OrderCancel, AuditEntity.Order)
  @ApiOperation({ summary: 'Cancel with a reason (any state before DELIVERED)' })
  @ApiOkResponse({ description: 'Cancelled', standardSchema: adminOrderSchema })
  @ApiErrors(NOT_FOUND, [409, 'ILLEGAL_TRANSITION'])
  async cancel(
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: cancelSchema }) body: z.infer<typeof cancelSchema>,
    @CurrentUser() staff: StaffPrincipal,
  ): Promise<AdminOrderDto> {
    await this.lifecycle.transition(
      id,
      OrderStatus.CANCELLED,
      { userId: staff.id, role: staff.role, riderId: null },
      body.reason,
    );
    return this.orders.detail(id);
  }
}

@ApiTags('admin: payments')
@ApiBearerAuth('staff')
@ApiErrors([401, 'UNAUTHORIZED'])
@Controller('admin/orders/:id/payments')
export class AdminPaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Get()
  @Permissions(Permission.PaymentsRead)
  @ApiOperation({ summary: 'Payments and refunds of an order' })
  @ApiOkResponse({ description: 'Payments', standardSchema: z.array(paymentSchema) })
  @ApiErrors([403, 'FORBIDDEN (needs payments:read)'], NOT_FOUND)
  list(@Param('id', { schema: idParamSchema }) id: string): Promise<PaymentDto[]> {
    return this.payments.list(id);
  }

  @Post()
  @Permissions(Permission.PaymentsWrite)
  @Audited(AuditAction.PaymentAdd, AuditEntity.Payment)
  @ApiOperation({
    summary: 'Record a payment',
    description:
      'Cash, bKash, Nagad or bank; isAdvance for money taken before delivery. Paid may not pass the total.',
  })
  @ApiCreatedResponse({ description: 'Recorded', standardSchema: paymentSchema })
  @ApiErrors(
    [403, 'FORBIDDEN (needs payments:write)'],
    NOT_FOUND,
    [409, 'CONFLICT: transaction id already recorded, or the order is cancelled'],
    [422, 'PAYMENT_EXCEEDS_DUE (details.due)'],
  )
  add(
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: paymentCreateSchema }) body: PaymentCreate,
    @CurrentUser() staff: StaffPrincipal,
  ): Promise<PaymentDto> {
    return this.payments.add(id, body, staff.id);
  }

  @Post(':paymentId/refund')
  @Permissions(Permission.PaymentsWrite)
  @Audited(AuditAction.PaymentRefund, AuditEntity.Payment)
  @ApiOperation({ summary: 'Refund part or all of a payment (a negative payment row)' })
  @ApiCreatedResponse({ description: 'Refund recorded', standardSchema: paymentSchema })
  @ApiErrors([403, 'FORBIDDEN (needs payments:write)'], NOT_FOUND, [
    422,
    'UNPROCESSABLE (details.refundable)',
  ])
  refund(
    @Param('id', { schema: idParamSchema }) id: string,
    @Param('paymentId', { schema: idParamSchema }) paymentId: string,
    @Body({ schema: refundSchema }) body: RefundBody,
    @CurrentUser() staff: StaffPrincipal,
  ): Promise<PaymentDto> {
    return this.payments.refund(id, paymentId, body, staff.id);
  }
}
