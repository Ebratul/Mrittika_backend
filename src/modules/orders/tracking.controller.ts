import { Controller, Get, Param, Query, Req, StreamableFile } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';

import { Audiences, CurrentCustomer } from '../../common/auth/decorators.js';
import { Audience, type CustomerPrincipal } from '../../common/auth/principal.js';
import { ApiPaginated } from '../../common/decorators/api-paginated.decorator.js';
import { Public } from '../../common/decorators/public.decorator.js';
import type { Paginated } from '../../common/dto/paginated.js';
import {
  type PaginationQuery,
  paginationQuerySchema,
} from '../../common/dto/pagination-query.dto.js';
import { ApiErrors } from '../auth/api-docs.js';
import type { LocaleQuery } from '../catalog/catalog.interface.js';
import { localeQuerySchema } from '../catalog/catalog.schemas.js';
import { DocumentsService } from '../documents/document.service.js';
import type { CustomerOrderSummary, TrackingDto, TrackQuery } from './order.interface.js';
import {
  customerOrderSummarySchema,
  orderNoParamSchema,
  trackingSchema,
  trackQuerySchema,
} from './order.schemas.js';
import { pdfFile } from './pdf-response.js';
import { TrackingService } from './tracking.service.js';

@ApiTags('orders: tracking')
@Public()
@Controller('orders/track')
export class TrackingController {
  constructor(
    private readonly tracking: TrackingService,
    private readonly documents: DocumentsService,
  ) {}

  @Get()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Track an order',
    description:
      'Order number and the phone used at checkout must both match; anything else is the same 404, so numbers cannot be probed.',
  })
  @ApiOkResponse({ description: 'Status, timeline and money', standardSchema: trackingSchema })
  @ApiErrors(
    [404, 'NOT_FOUND'],
    [429, 'TOO_MANY_REQUESTS (also after repeated misses for a phone)'],
  )
  track(
    @Query({ schema: trackQuerySchema }) query: TrackQuery,
    @Req() request: Request,
  ): Promise<TrackingDto> {
    return this.tracking.track(query.orderNo, query.phone, query.locale, request.ip ?? null);
  }

  @Get('invoice.pdf')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiProduces('application/pdf')
  @ApiOperation({ summary: 'Cash memo as PDF, under the same rule as tracking' })
  @ApiOkResponse({ description: 'PDF' })
  @ApiErrors([404, 'NOT_FOUND'], [429, 'TOO_MANY_REQUESTS'], [503, 'PDF_UNAVAILABLE'])
  async invoice(
    @Query({ schema: trackQuerySchema }) query: TrackQuery,
    @Req() request: Request,
  ): Promise<StreamableFile> {
    const row = await this.tracking.invoiceRow(query.orderNo, query.phone, request.ip ?? null);
    return pdfFile(await this.documents.invoice(row, 'customer'), row.orderNo);
  }
}

@ApiTags('customers: me')
@ApiBearerAuth('customer')
@Audiences(Audience.Customer)
@ApiErrors([401, 'UNAUTHORIZED'])
@Controller('customers/me/orders')
export class CustomerOrdersController {
  constructor(private readonly tracking: TrackingService) {}

  @Get()
  @ApiOperation({ summary: 'My orders, newest first' })
  @ApiPaginated(customerOrderSummarySchema)
  list(
    @CurrentCustomer() customer: CustomerPrincipal,
    @Query({ schema: paginationQuerySchema }) query: PaginationQuery,
  ): Promise<Paginated<CustomerOrderSummary>> {
    return this.tracking.myOrders(customer.id, query.page, query.pageSize);
  }

  @Get(':orderNo')
  @ApiOperation({ summary: 'One of my orders' })
  @ApiOkResponse({ description: 'Order', standardSchema: trackingSchema })
  @ApiErrors([404, 'NOT_FOUND (also for orders of other customers)'])
  one(
    @CurrentCustomer() customer: CustomerPrincipal,
    @Param('orderNo', { schema: orderNoParamSchema }) orderNo: string,
    @Query({ schema: localeQuerySchema }) query: LocaleQuery,
  ): Promise<TrackingDto> {
    return this.tracking.myOrder(customer.id, orderNo, query.locale);
  }
}
