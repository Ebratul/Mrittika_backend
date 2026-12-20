import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';

import { CurrentUser, Permissions } from '../../common/auth/decorators.js';
import { Permission } from '../../common/auth/permissions.js';
import type { StaffPrincipal } from '../../common/auth/principal.js';
import { ApiPaginated } from '../../common/decorators/api-paginated.decorator.js';
import { Public } from '../../common/decorators/public.decorator.js';
import { idParamSchema } from '../../common/dto/fields.js';
import type { Paginated } from '../../common/dto/paginated.js';
import { AuditAction, AuditEntity } from '../audit/audit-actions.js';
import { Audited } from '../audit/audited.decorator.js';
import { ApiErrors } from '../auth/api-docs.js';
import type {
  BookingAccepted,
  BookingConfirmBody,
  BookingDto,
  BookingListQuery,
  BookingQuoteBody,
  BookingRequest,
  CalendarDay,
} from './booking.interface.js';
import {
  bookingAcceptedSchema,
  bookingCancelSchema,
  bookingListQuerySchema,
  bookingRequestSchema,
  bookingSchema,
  calendarDaySchema,
  calendarQuerySchema,
  confirmSchema,
  quoteSchema,
} from './booking.schemas.js';
import { BookingsService } from './booking.service.js';

@ApiTags('bookings')
@Public()
@Controller('bookings')
export class BookingsPublicController {
  constructor(private readonly bookings: BookingsService) {}

  @Post()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary: 'Request an event booking',
    description:
      'Nothing is charged online; staff send a quote (business-rules §1.2). With a program menu, guests must reach its minGuests.',
  })
  @ApiAcceptedResponse({ description: 'Received', standardSchema: bookingAcceptedSchema })
  @ApiErrors(
    [400, 'VALIDATION_FAILED'],
    [422, 'LEAD_TIME or UNPROCESSABLE'],
    [429, 'TOO_MANY_REQUESTS'],
  )
  request(@Body({ schema: bookingRequestSchema }) body: BookingRequest): Promise<BookingAccepted> {
    return this.bookings.request(body);
  }
}

@ApiTags('admin: bookings')
@ApiBearerAuth('staff')
@ApiErrors([401, 'UNAUTHORIZED'])
@Controller('admin/bookings')
export class BookingsAdminController {
  constructor(private readonly bookings: BookingsService) {}

  @Get()
  @Permissions(Permission.BookingsRead)
  @ApiOperation({ summary: 'Bookings by event date' })
  @ApiPaginated(bookingSchema)
  @ApiErrors([403, 'FORBIDDEN (needs bookings:read)'])
  list(
    @Query({ schema: bookingListQuerySchema }) query: BookingListQuery,
  ): Promise<Paginated<BookingDto>> {
    return this.bookings.list(query);
  }

  @Get('calendar')
  @Permissions(Permission.BookingsRead)
  @ApiOperation({ summary: 'A month of events by Dhaka day, cancelled ones left out' })
  @ApiOkResponse({ description: 'Days with bookings', standardSchema: z.array(calendarDaySchema) })
  @ApiErrors([403, 'FORBIDDEN (needs bookings:read)'])
  calendar(
    @Query({ schema: calendarQuerySchema }) query: z.infer<typeof calendarQuerySchema>,
  ): Promise<CalendarDay[]> {
    return this.bookings.calendar(query.month);
  }

  @Get(':id')
  @Permissions(Permission.BookingsRead)
  @ApiOperation({ summary: 'One booking' })
  @ApiOkResponse({ description: 'Booking', standardSchema: bookingSchema })
  @ApiErrors([403, 'FORBIDDEN (needs bookings:read)'], [404, 'NOT_FOUND'])
  get(@Param('id', { schema: idParamSchema }) id: string): Promise<BookingDto> {
    return this.bookings.get(id);
  }

  @Post(':id/quote')
  @HttpCode(HttpStatus.OK)
  @Permissions(Permission.BookingsWrite)
  @Audited(AuditAction.BookingQuote, AuditEntity.EventBooking)
  @ApiOperation({ summary: 'Send or change the quote (REQUESTED or QUOTED)' })
  @ApiOkResponse({ description: 'Quoted', standardSchema: bookingSchema })
  @ApiErrors(
    [403, 'FORBIDDEN (needs bookings:write)'],
    [404, 'NOT_FOUND'],
    [409, 'ILLEGAL_TRANSITION'],
  )
  quote(
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: quoteSchema }) body: BookingQuoteBody,
  ): Promise<BookingDto> {
    return this.bookings.quote(id, body);
  }

  @Post(':id/confirm')
  @HttpCode(HttpStatus.OK)
  @Permissions(Permission.BookingsWrite)
  @Audited(AuditAction.BookingConfirm, AuditEntity.EventBooking)
  @ApiOperation({
    summary: 'Confirm with the advance',
    description:
      'Creates the order (one line at the quoted amount, delivery charge pending) and records the advance as an isAdvance payment, in one transaction.',
  })
  @ApiOkResponse({ description: 'Confirmed, with its order', standardSchema: bookingSchema })
  @ApiErrors(
    [403, 'FORBIDDEN (needs bookings:write)'],
    [404, 'NOT_FOUND'],
    [409, 'ILLEGAL_TRANSITION (quote first)'],
    [422, 'UNPROCESSABLE: advance above the quote, or zone not served'],
  )
  confirm(
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: confirmSchema }) body: BookingConfirmBody,
    @CurrentUser() staff: StaffPrincipal,
  ): Promise<BookingDto> {
    return this.bookings.confirm(id, body, staff);
  }

  @Post(':id/complete')
  @HttpCode(HttpStatus.OK)
  @Permissions(Permission.BookingsWrite)
  @Audited(AuditAction.BookingComplete, AuditEntity.EventBooking)
  @ApiOperation({ summary: 'Mark the event served' })
  @ApiOkResponse({ description: 'Completed', standardSchema: bookingSchema })
  @ApiErrors(
    [403, 'FORBIDDEN (needs bookings:write)'],
    [404, 'NOT_FOUND'],
    [409, 'ILLEGAL_TRANSITION'],
  )
  complete(@Param('id', { schema: idParamSchema }) id: string): Promise<BookingDto> {
    return this.bookings.complete(id);
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @Permissions(Permission.BookingsWrite)
  @Audited(AuditAction.BookingCancel, AuditEntity.EventBooking)
  @ApiOperation({ summary: 'Cancel with a reason; an open order of the booking is cancelled too' })
  @ApiOkResponse({ description: 'Cancelled', standardSchema: bookingSchema })
  @ApiErrors(
    [403, 'FORBIDDEN (needs bookings:write)'],
    [404, 'NOT_FOUND'],
    [409, 'ILLEGAL_TRANSITION'],
  )
  cancel(
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: bookingCancelSchema }) body: z.infer<typeof bookingCancelSchema>,
    @CurrentUser() staff: StaffPrincipal,
  ): Promise<BookingDto> {
    return this.bookings.cancel(id, body.reason, staff);
  }
}
