import { HttpStatus, Injectable } from '@nestjs/common';

import type { StaffPrincipal } from '../../common/auth/principal.js';
import { toCsv } from '../../common/csv.js';
import { Paginated } from '../../common/dto/paginated.js';
import { AppError } from '../../common/errors/app-error.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import { dhakaDate, dhakaDayRange } from '../../common/time/dhaka.js';
import { type Order, OrderStatus, Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditContext } from '../audit/audit-context.js';
import { CustomersService } from '../customers/customer.service.js';
import { NotificationsService } from '../notifications/notification.service.js';
import { OrderFactory } from './order.factory.js';
import type {
  AdminOrderCreate,
  AdminOrderDto,
  AdminOrderExportQuery,
  AdminOrderListItem,
  AdminOrderListQuery,
  ChargesBody,
  StatusCounts,
} from './order.interface.js';
import {
  DETAIL_INCLUDE,
  type DetailRow,
  KITCHEN_INCLUDE,
  type KitchenRow,
  LIST_INCLUDE,
  moneyOf,
  readAddress,
  toAdminOrder,
  toLine,
  toListItem,
} from './order.mappers.js';
import type { CartLine } from './order.schemas.js';
import { lockOrder, orderNotFound, refreshTotals } from './order-totals.js';
import { isOpen } from './order-transitions.js';
import { PricingService } from './pricing.service.js';

const EXPORT_LIMIT = 5000;

function closed(): AppError {
  return new AppError(
    ErrorCode.CONFLICT,
    'Delivered and cancelled orders cannot be changed',
    HttpStatus.CONFLICT,
  );
}

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pricing: PricingService,
    private readonly factory: OrderFactory,
    private readonly customers: CustomersService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditContext,
  ) {}

  private where(query: AdminOrderExportQuery, withStatus = true): Prisma.OrderWhereInput {
    const range: Prisma.DateTimeFilter = {};
    if (query.from) range.gte = dhakaDayRange(query.from).start;
    if (query.to) range.lt = dhakaDayRange(query.to).end;
    const q = query.q;
    return {
      ...(withStatus && query.status && { status: query.status }),
      ...((query.from ?? query.to) && { [query.dateField]: range }),
      zoneId: query.zoneId,
      riderId: query.riderId,
      paymentStatus: query.paymentStatus,
      source: query.source,
      ...(q && {
        OR: [
          { orderNo: { contains: q.toUpperCase() } },
          { contactPhone: { contains: q.replace(/\D/g, '') || q } },
          { contactName: { contains: q, mode: 'insensitive' } },
        ],
      }),
    };
  }

  async list(query: AdminOrderListQuery): Promise<Paginated<AdminOrderListItem>> {
    const where = this.where(query);
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.order.findMany({
        where,
        include: LIST_INCLUDE,
        // createdAt is never null; ordering it without NULLS LAST lets Postgres walk (status, createdAt).
        orderBy:
          query.dateField === 'createdAt'
            ? [{ createdAt: 'desc' }, { id: 'desc' }]
            : [
                { [query.dateField]: { sort: 'desc', nulls: 'last' } },
                { createdAt: 'desc' },
                { id: 'desc' },
              ],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.order.count({ where }),
    ]);
    return new Paginated(rows.map(toListItem), total, query.page, query.pageSize);
  }

  /** Orders per status for the same filters (the status filter itself is ignored). */
  async counts(query: AdminOrderExportQuery): Promise<StatusCounts> {
    const groups = await this.prisma.order.groupBy({
      by: ['status'],
      where: this.where(query, false),
      _count: { _all: true },
    });
    const counts = Object.fromEntries(
      Object.values(OrderStatus).map((status) => [status, 0]),
    ) as StatusCounts;
    for (const group of groups) counts[group.status] = group._count._all;
    return counts;
  }

  async exportCsv(query: AdminOrderExportQuery): Promise<string> {
    const rows = await this.prisma.order.findMany({
      where: this.where(query),
      include: LIST_INCLUDE,
      orderBy: [{ [query.dateField]: { sort: 'asc', nulls: 'last' } }],
      take: EXPORT_LIMIT,
    });
    return toCsv(
      [
        'orderNo',
        'createdDay',
        'scheduledAt',
        'status',
        'source',
        'contactName',
        'contactPhone',
        'zone',
        'rider',
        'subtotal',
        'discount',
        'deliveryCharge',
        'total',
        'paid',
        'due',
        'paymentStatus',
      ],
      rows.map((row) => {
        const money = moneyOf(row);
        return [
          row.orderNo,
          dhakaDate(row.createdAt),
          row.scheduledAt?.toISOString() ?? null,
          row.status,
          row.source,
          row.contactName,
          row.contactPhone,
          readAddress(row.addressSnapshot).zoneNameBn,
          row.rider?.name ?? null,
          money.subtotal,
          money.discount,
          money.deliveryCharge,
          money.total,
          money.paid,
          money.due,
          money.paymentStatus,
        ];
      }),
    );
  }

  async detailRow(id: string): Promise<DetailRow> {
    const row = await this.prisma.order.findUnique({ where: { id }, include: DETAIL_INCLUDE });
    if (!row) throw orderNotFound();
    return row;
  }

  async detail(id: string): Promise<AdminOrderDto> {
    return toAdminOrder(await this.detailRow(id));
  }

  async kitchenRow(id: string): Promise<KitchenRow> {
    const row = await this.prisma.order.findUnique({ where: { id }, include: KITCHEN_INCLUDE });
    if (!row) throw orderNotFound();
    return row;
  }

  /** Phone and WhatsApp orders: same pricing and lines as checkout; staff may take short-notice orders. */
  async create(body: AdminOrderCreate, staff: StaffPrincipal): Promise<AdminOrderDto> {
    const cart = await this.pricing.price(body.items);
    const customer = await this.customers.upsertGuestByPhone(body.contact.phone, body.contact.name);
    const order = await this.prisma.$transaction(async (tx) => {
      const created = await this.factory.create(tx, {
        customerId: customer.id,
        contactName: body.contact.name,
        contactPhone: body.contact.phone,
        zoneId: body.zoneId,
        addressLine: body.address.line,
        landmark: body.address.landmark ?? null,
        scheduledAt: new Date(body.scheduledAt),
        notes: body.notes ?? null,
        source: body.source,
        locale: 'bn',
        cart,
        paymentIntent: body.paymentIntent ?? null,
        paymentTrxId: null,
        deliveryCharge: body.deliveryCharge ? new Prisma.Decimal(body.deliveryCharge) : null,
        createdById: staff.id,
        eventBookingId: null,
      });
      return created;
    });
    this.audit.setEntityId(order.id);
    await this.notifications.order('order.received', order.id);
    return this.detail(order.id);
  }

  /** Lines can change only before confirmation; they are re-priced from the catalog. */
  /**
   * Runs an edit under the order's row lock, after re-reading it there: a status checked before the lock
   * could change underneath (confirmed by a colleague, delivered by the rider) before the write lands.
   */
  private async locked(
    id: string,
    edit: (tx: Prisma.TransactionClient, order: Order) => Promise<void>,
  ): Promise<AdminOrderDto> {
    await this.prisma.$transaction(async (tx) => {
      await lockOrder(tx, id);
      const order = await tx.order.findUniqueOrThrow({ where: { id } });
      if (!isOpen(order.status)) throw closed();
      await edit(tx, order);
    });
    return this.detail(id);
  }

  /** Lines can change only before confirmation; they are re-priced from the catalog. */
  async replaceItems(id: string, items: CartLine[]): Promise<AdminOrderDto> {
    const cart = await this.pricing.price(items);
    return this.locked(id, async (tx, order) => {
      if (order.status !== OrderStatus.PENDING_CONFIRMATION) {
        throw new AppError(
          ErrorCode.CONFLICT,
          'Lines can only change while the order waits for confirmation',
          HttpStatus.CONFLICT,
        );
      }
      const lines = await tx.orderItem.findMany({ where: { orderId: id } });
      this.audit.setBefore({
        items: lines.map((line) => toLine(line, 'bn')),
        subtotal: order.subtotal.toFixed(2),
      });
      await tx.orderItem.deleteMany({ where: { orderId: id } });
      await tx.orderItem.createMany({ data: cart.lines.map((line) => ({ ...line, orderId: id })) });
      await refreshTotals(tx, id);
    });
  }

  setCharges(id: string, body: ChargesBody): Promise<AdminOrderDto> {
    return this.locked(id, async (tx, order) => {
      this.audit.setBefore({
        deliveryCharge: order.deliveryCharge?.toFixed(2) ?? null,
        discount: order.discount.toFixed(2),
        total: order.total.toFixed(2),
      });
      await refreshTotals(tx, id, {
        ...(body.deliveryCharge !== undefined && {
          deliveryCharge: new Prisma.Decimal(body.deliveryCharge),
        }),
        ...(body.discount !== undefined && { discount: new Prisma.Decimal(body.discount) }),
      });
    });
  }

  async assignRider(id: string, riderId: string): Promise<AdminOrderDto> {
    const rider = await this.prisma.db.rider.findUnique({ where: { id: riderId } });
    if (!rider?.isActive) {
      throw new AppError(
        ErrorCode.UNPROCESSABLE,
        'Choose an active rider',
        HttpStatus.UNPROCESSABLE_ENTITY,
        [{ path: 'riderId', message: 'not an active rider' }],
      );
    }
    return this.locked(id, async (tx, order) => {
      this.audit.setBefore({ riderId: order.riderId });
      await tx.order.update({ where: { id }, data: { riderId } });
    });
  }

  /** A rider already on the way stays assigned; cancel or deliver first. */
  unassignRider(id: string): Promise<AdminOrderDto> {
    return this.locked(id, async (tx, order) => {
      this.audit.setBefore({ riderId: order.riderId });
      if (order.status === OrderStatus.OUT_FOR_DELIVERY) {
        throw new AppError(
          ErrorCode.CONFLICT,
          'The rider is already on the way',
          HttpStatus.CONFLICT,
        );
      }
      await tx.order.update({ where: { id }, data: { riderId: null } });
    });
  }
}
