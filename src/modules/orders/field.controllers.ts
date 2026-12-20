import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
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
import { idParamSchema } from '../../common/dto/fields.js';
import { AuditAction, AuditEntity } from '../audit/audit-actions.js';
import { Audited } from '../audit/audited.decorator.js';
import { ApiErrors } from '../auth/api-docs.js';
import { DocumentsService } from '../documents/document.service.js';
import { KitchenService } from './kitchen.service.js';
import type { KitchenOrderDto, PaymentDto, RiderDeliveryDto } from './order.interface.js';
import {
  cashCollectSchema,
  dayQuerySchema,
  kitchenOrderSchema,
  paymentSchema,
  riderDeliverySchema,
} from './order.schemas.js';
import { pdfFile } from './pdf-response.js';
import { RiderService } from './rider.service.js';

@ApiTags('kitchen')
@ApiBearerAuth('staff')
@ApiErrors([401, 'UNAUTHORIZED'])
@Controller('kitchen/orders')
export class KitchenController {
  constructor(
    private readonly kitchen: KitchenService,
    private readonly documents: DocumentsService,
  ) {}

  @Get()
  @Permissions(Permission.OrdersReadToday)
  @ApiErrors([403, 'FORBIDDEN (needs orders:read:today)'])
  @ApiOperation({ summary: "Today's confirmed and preparing orders (Dhaka day)" })
  @ApiOkResponse({ description: 'Orders', standardSchema: z.array(kitchenOrderSchema) })
  list(): Promise<KitchenOrderDto[]> {
    return this.kitchen.orders();
  }

  @Get(':id/ticket.pdf')
  @Permissions(Permission.OrdersReadToday)
  @ApiProduces('application/pdf')
  @ApiOperation({ summary: "Kitchen ticket for one of today's orders" })
  @ApiOkResponse({ description: 'PDF' })
  @ApiErrors(
    [403, 'FORBIDDEN (needs orders:read:today)'],
    [404, 'NOT_FOUND (not on today’s list)'],
    [503, 'PDF_UNAVAILABLE'],
  )
  async ticket(@Param('id', { schema: idParamSchema }) id: string): Promise<StreamableFile> {
    const row = await this.kitchen.ticketRow(id);
    return pdfFile(await this.documents.kitchenTicket(row), `${row.orderNo}-kitchen`);
  }

  @Post(':id/preparing')
  @HttpCode(HttpStatus.OK)
  @Permissions(Permission.OrdersPrepare)
  @Audited(AuditAction.OrderStatusChange, AuditEntity.Order)
  @ApiOperation({ summary: 'Start cooking: CONFIRMED → PREPARING' })
  @ApiOkResponse({ description: 'Updated', standardSchema: kitchenOrderSchema })
  @ApiErrors(
    [403, 'FORBIDDEN (needs orders:prepare)'],
    [404, 'NOT_FOUND'],
    [409, 'ILLEGAL_TRANSITION'],
  )
  preparing(
    @Param('id', { schema: idParamSchema }) id: string,
    @CurrentUser() user: StaffPrincipal,
  ): Promise<KitchenOrderDto> {
    return this.kitchen.startPreparing(user, id);
  }
}

@ApiTags('rider')
@ApiBearerAuth('staff')
@Permissions(Permission.DeliveriesOwn)
@ApiErrors([401, 'UNAUTHORIZED'], [403, 'FORBIDDEN (needs deliveries:own and a linked rider)'])
@Controller('rider/deliveries')
export class RiderController {
  constructor(private readonly rider: RiderService) {}

  @Get()
  @ApiOperation({ summary: 'My deliveries for one Dhaka day (today by default)' })
  @ApiOkResponse({ description: 'Deliveries', standardSchema: z.array(riderDeliverySchema) })
  list(
    @CurrentUser() user: StaffPrincipal,
    @Query({ schema: dayQuerySchema }) query: z.infer<typeof dayQuerySchema>,
  ): Promise<RiderDeliveryDto[]> {
    return this.rider.deliveries(user, query.date);
  }

  @Post(':id/delivered')
  @HttpCode(HttpStatus.OK)
  @Audited(AuditAction.OrderStatusChange, AuditEntity.Order)
  @ApiOperation({ summary: 'Mark my delivery delivered (OUT_FOR_DELIVERY → DELIVERED)' })
  @ApiOkResponse({ description: 'Updated', standardSchema: riderDeliverySchema })
  @ApiErrors([404, 'NOT_FOUND (also another rider’s order)'], [409, 'ILLEGAL_TRANSITION'])
  delivered(
    @Param('id', { schema: idParamSchema }) id: string,
    @CurrentUser() user: StaffPrincipal,
  ): Promise<RiderDeliveryDto> {
    return this.rider.markDelivered(user, id);
  }

  @Post(':id/cash')
  @Audited(AuditAction.PaymentAdd, AuditEntity.Payment)
  @ApiOperation({
    summary: 'Record cash collected at the door',
    description: 'At most what is still due.',
  })
  @ApiCreatedResponse({ description: 'Payment', standardSchema: paymentSchema })
  @ApiErrors(
    [404, 'NOT_FOUND'],
    [409, 'CONFLICT: not out for delivery'],
    [422, 'PAYMENT_EXCEEDS_DUE'],
  )
  cash(
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: cashCollectSchema }) body: z.infer<typeof cashCollectSchema>,
    @CurrentUser() user: StaffPrincipal,
  ): Promise<PaymentDto> {
    return this.rider.collectCash(user, id, body.amount, body.note ?? null);
  }
}
