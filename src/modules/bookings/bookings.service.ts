import { HttpStatus, Injectable } from '@nestjs/common';

import type { StaffPrincipal } from '../../common/auth/principal.js';
import { Paginated } from '../../common/dto/paginated.js';
import { AppError } from '../../common/errors/app-error.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import { toBanglaDigits } from '../../common/i18n/digits.js';
import { Clock } from '../../common/time/clock.js';
import { dhakaDate, dhakaMonthRange } from '../../common/time/dhaka.js';
import {
  BookingStatus,
  OrderSource,
  OrderStatus,
  PaymentMethod,
  Prisma,
} from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditContext } from '../audit/audit-context.js';
import { SettingsService } from '../content/settings.service.js';
import { CustomersService } from '../customers/customers.service.js';
import { bookingRef, NotificationsService } from '../notifications/notifications.service.js';
import { assertLeadTime } from '../orders/lead-time.js';
import { OrderFactory } from '../orders/order.factory.js';
import { OrderLifecycleService } from '../orders/order-lifecycle.service.js';
import { refreshTotals } from '../orders/order-totals.js';
import { isOpen } from '../orders/order-transitions.js';
import { PublicLimitsService } from '../orders/public-limits.service.js';
import { assertBookingMove } from './booking-transitions.js';
import type {
  BookingAccepted,
  BookingConfirmBody,
  BookingDto,
  BookingListQuery,
  BookingQuoteBody,
  BookingRequest,
  CalendarDay,
} from './bookings.schemas.js';

const DAY_MS = 24 * 60 * 60_000;
// A year's horizon catches typos in the year; the notice comes from the order lead-time settings.
const MAX_AHEAD_DAYS = 365;

const INCLUDE = {
  programMenu: {
    select: { id: true, tier: true, nameBn: true, perHeadPrice: true, minGuests: true },
  },
  order: { select: { id: true, orderNo: true, status: true } },
} as const;
type Row = Prisma.EventBookingGetPayload<{ include: typeof INCLUDE }>;

function toBooking(row: Row): BookingDto {
  return {
    id: row.id,
    ref: bookingRef(row.id),
    status: row.status,
    eventType: row.eventType,
    eventDate: row.eventDate.toISOString(),
    guests: row.guests,
    venue: row.venue,
    programMenu: row.programMenu && {
      id: row.programMenu.id,
      tier: row.programMenu.tier,
      nameBn: row.programMenu.nameBn,
      perHeadPrice: row.programMenu.perHeadPrice.toFixed(2),
    },
    estimate: row.programMenu?.perHeadPrice.times(row.guests).toFixed(2) ?? null,
    contactName: row.contactName,
    contactPhone: row.contactPhone,
    locale: row.locale,
    notes: row.notes,
    quotedAmount: row.quotedAmount?.toFixed(2) ?? null,
    quoteNote: row.quoteNote,
    advanceAmount: row.advanceAmount?.toFixed(2) ?? null,
    cancelReason: row.cancelReason,
    order: row.order && { id: row.order.id, orderNo: row.order.orderNo },
    createdAt: row.createdAt.toISOString(),
    quotedAt: row.quotedAt?.toISOString() ?? null,
    confirmedAt: row.confirmedAt?.toISOString() ?? null,
    completedAt: row.completedAt?.toISOString() ?? null,
    cancelledAt: row.cancelledAt?.toISOString() ?? null,
  };
}

function invalid(path: string, message: string): AppError {
  return new AppError(ErrorCode.UNPROCESSABLE, message, HttpStatus.UNPROCESSABLE_ENTITY, [
    { path, message },
  ]);
}

@Injectable()
export class BookingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly customers: CustomersService,
    private readonly factory: OrderFactory,
    private readonly lifecycle: OrderLifecycleService,
    private readonly notifications: NotificationsService,
    private readonly settings: SettingsService,
    private readonly limits: PublicLimitsService,
    private readonly audit: AuditContext,
    private readonly clock: Clock,
  ) {}

  /** Public request: nothing is charged; staff quote it (business-rules §1.2). */
  async request(body: BookingRequest): Promise<BookingAccepted> {
    const eventDate = new Date(body.eventDate);
    const now = this.clock.now();
    if (eventDate.getTime() - now.getTime() > MAX_AHEAD_DAYS * DAY_MS)
      throw invalid('eventDate', 'at most a year ahead');
    const values = await this.settings.values(['order.minLeadHours', 'order.sameDayAllowed']);
    assertLeadTime(eventDate, now, {
      minLeadHours: Number(values['order.minLeadHours']),
      sameDayAllowed: values['order.sameDayAllowed'] === true,
    });
    if (body.programMenuId) {
      const menu = await this.prisma.db.programMenu.findUnique({
        where: { id: body.programMenuId },
      });
      if (!menu?.isActive) throw invalid('programMenuId', 'not an available program menu');
      if (body.guests < menu.minGuests)
        throw invalid('guests', `at least ${String(menu.minGuests)} guests for this menu`);
    }
    await this.limits.booking(body.contact.phone);
    const customer = await this.customers.upsertGuestByPhone(body.contact.phone, body.contact.name);
    if (customer.isBlocked || customer.deletedAt) {
      throw new AppError(
        ErrorCode.UNPROCESSABLE,
        'This phone number cannot book online; please call us',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }
    const row = await this.prisma.eventBooking.create({
      data: {
        customerId: customer.id,
        contactName: body.contact.name,
        contactPhone: body.contact.phone,
        locale: body.locale,
        eventType: body.eventType,
        eventDate,
        guests: body.guests,
        venue: body.venue,
        programMenuId: body.programMenuId ?? null,
        notes: body.notes ?? null,
      },
      include: INCLUDE,
    });
    await this.notifications.booking('booking.received', row.id, {
      bookingRef: bookingRef(row.id),
      eventDate: row.eventDate.toISOString(),
    });
    const booking = toBooking(row);
    return { ref: booking.ref, status: booking.status, estimate: booking.estimate };
  }

  async list(query: BookingListQuery): Promise<Paginated<BookingDto>> {
    const where: Prisma.EventBookingWhereInput = {
      status: query.status,
      ...(query.month && {
        eventDate: {
          gte: dhakaMonthRange(query.month).start,
          lt: dhakaMonthRange(query.month).end,
        },
      }),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.eventBooking.findMany({
        where,
        include: INCLUDE,
        orderBy: { eventDate: 'asc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.eventBooking.count({ where }),
    ]);
    return new Paginated(rows.map(toBooking), total, query.page, query.pageSize);
  }

  /** Bookings of a month by Dhaka day, cancelled ones left out. */
  async calendar(month: string): Promise<CalendarDay[]> {
    const { start, end } = dhakaMonthRange(month);
    const rows = await this.prisma.eventBooking.findMany({
      where: { eventDate: { gte: start, lt: end }, status: { not: BookingStatus.CANCELLED } },
      include: INCLUDE,
      orderBy: { eventDate: 'asc' },
    });
    const days = new Map<string, CalendarDay>();
    for (const row of rows) {
      const date = dhakaDate(row.eventDate);
      const day = days.get(date) ?? { date, bookings: [] };
      day.bookings.push({
        id: row.id,
        ref: bookingRef(row.id),
        status: row.status,
        eventType: row.eventType,
        guests: row.guests,
        contactName: row.contactName,
        eventDate: row.eventDate.toISOString(),
      });
      days.set(date, day);
    }
    return [...days.values()];
  }

  private async load(id: string): Promise<Row> {
    const row = await this.prisma.eventBooking.findUnique({ where: { id }, include: INCLUDE });
    if (!row) throw new AppError(ErrorCode.NOT_FOUND, 'Booking not found', HttpStatus.NOT_FOUND);
    return row;
  }

  async get(id: string): Promise<BookingDto> {
    return toBooking(await this.load(id));
  }

  /**
   * Every move runs under the booking's row lock and re-reads it there, so a cancel and a confirm sent at
   * the same moment apply one after the other instead of leaving a cancelled booking with a live order.
   */
  private async move<T>(
    id: string,
    to: BookingStatus,
    work: (tx: Prisma.TransactionClient, booking: Row) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "EventBooking" WHERE "id" = ${id}::uuid FOR UPDATE`;
      if (locked.length === 0)
        throw new AppError(ErrorCode.NOT_FOUND, 'Booking not found', HttpStatus.NOT_FOUND);
      const booking = await tx.eventBooking.findUniqueOrThrow({ where: { id }, include: INCLUDE });
      this.audit.setBefore(toBooking(booking));
      assertBookingMove(booking.status, to);
      return work(tx, booking);
    });
  }

  async quote(id: string, body: BookingQuoteBody): Promise<BookingDto> {
    const row = await this.move(id, BookingStatus.QUOTED, (tx) =>
      tx.eventBooking.update({
        where: { id },
        data: {
          status: BookingStatus.QUOTED,
          quotedAmount: new Prisma.Decimal(body.quotedAmount),
          quoteNote: body.note ?? null,
          quotedAt: this.clock.now(),
        },
        include: INCLUDE,
      }),
    );
    await this.notifications.booking('booking.quoted', id, {
      bookingRef: bookingRef(id),
      eventDate: row.eventDate.toISOString(),
      quotedAmount: body.quotedAmount,
    });
    return toBooking(row);
  }

  /**
   * D4: confirming converts the booking into an order (one line: the event at the quoted amount, delivery
   * charge pending like any order) and records the advance against it, in one transaction.
   */
  async confirm(id: string, body: BookingConfirmBody, staff: StaffPrincipal): Promise<BookingDto> {
    const advance = new Prisma.Decimal(body.advance.amount);
    if (body.advance.trxId && body.advance.method === PaymentMethod.CASH)
      throw invalid('advance.trxId', 'cash has no transaction id');
    const order = await this.move(id, BookingStatus.CONFIRMED, async (tx, before) => {
      const quoted = before.quotedAmount;
      if (!quoted) throw invalid('quotedAmount', 'quote the booking first');
      if (advance.gt(quoted)) throw invalid('advance.amount', 'the advance is more than the quote');
      const label = `${toBanglaDigits(before.guests)} জন`;
      const created = await this.factory.create(tx, {
        customerId: before.customerId,
        contactName: before.contactName,
        contactPhone: before.contactPhone,
        zoneId: body.zoneId,
        addressLine: before.venue,
        landmark: null,
        scheduledAt: before.eventDate,
        notes: before.notes,
        source: OrderSource.ADMIN,
        locale: before.locale,
        cart: {
          lines: [
            {
              productId: null,
              variantId: null,
              setMenuId: null,
              nameBn: before.programMenu?.nameBn ?? 'অনুষ্ঠানের ক্যাটারিং',
              nameEn: null,
              variantLabelBn: label,
              variantLabelEn: `${String(before.guests)} guests`,
              persons: before.guests,
              quantity: 1,
              unitPrice: quoted,
              lineTotal: quoted,
            },
          ],
          subtotal: quoted,
          productLeadHours: 0,
        },
        paymentIntent: null,
        paymentTrxId: null,
        deliveryCharge: null,
        createdById: staff.id,
        eventBookingId: id,
      });
      await tx.payment.create({
        data: {
          orderId: created.id,
          method: body.advance.method,
          amount: advance,
          isAdvance: true,
          trxId: body.advance.trxId ?? null,
          receivedAt: body.advance.receivedAt
            ? new Date(body.advance.receivedAt)
            : this.clock.now(),
          receivedById: staff.id,
          note: 'Event advance',
        },
      });
      await refreshTotals(tx, created.id);
      await tx.eventBooking.update({
        where: { id },
        data: {
          status: BookingStatus.CONFIRMED,
          advanceAmount: advance,
          confirmedAt: this.clock.now(),
        },
      });
      return created;
    });
    await this.notifications.booking('booking.confirmed', id, {
      bookingRef: bookingRef(id),
      advanceAmount: advance.toFixed(2),
      orderNo: order.orderNo,
    });
    return this.get(id);
  }

  async complete(id: string): Promise<BookingDto> {
    await this.move(id, BookingStatus.COMPLETED, (tx) =>
      tx.eventBooking.update({
        where: { id },
        data: { status: BookingStatus.COMPLETED, completedAt: this.clock.now() },
      }),
    );
    return this.get(id);
  }

  /** Cancelling a confirmed booking also cancels its open order, in the same transaction and with the same reason. */
  async cancel(id: string, reason: string, staff: StaffPrincipal): Promise<BookingDto> {
    await this.move(id, BookingStatus.CANCELLED, async (tx, booking) => {
      await tx.eventBooking.update({
        where: { id },
        data: {
          status: BookingStatus.CANCELLED,
          cancelReason: reason,
          cancelledAt: this.clock.now(),
        },
      });
      if (booking.order && isOpen(booking.order.status)) {
        await this.lifecycle.apply(
          tx,
          booking.order.id,
          OrderStatus.CANCELLED,
          { userId: staff.id, role: staff.role, riderId: null },
          reason,
        );
      }
    });
    return this.get(id);
  }
}
