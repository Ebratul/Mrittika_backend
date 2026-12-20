import { Injectable } from '@nestjs/common';

import { Paginated } from '../../common/dto/paginated.js';
import type { Locale } from '../../common/i18n/locale.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { CustomerOrderSummary, TrackingDto } from './order.interface.js';
import {
  DETAIL_INCLUDE,
  type DetailRow,
  LIST_INCLUDE,
  toCustomerSummary,
  toTracking,
  TRACKING_INCLUDE,
} from './order.mappers.js';
import { orderNotFound } from './order-totals.js';
import { PublicLimitsService } from './public-limits.service.js';

/** Public tracking and a customer's own orders. Nothing here is reachable by order number alone. */
@Injectable()
export class TrackingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly limits: PublicLimitsService,
  ) {}

  /**
   * Both must match; a wrong phone is indistinguishable from an unknown order (D7). Misses are counted per
   * phone and per client, so walking the sequential order numbers for one phone locks out quickly.
   */
  private async find<T>(
    phone: string,
    ip: string | null,
    load: () => Promise<T | null>,
  ): Promise<T> {
    await this.limits.assertCanTrack(phone, ip);
    const row = await load();
    if (!row) {
      await this.limits.trackMiss(phone, ip);
      throw orderNotFound();
    }
    return row;
  }

  async track(
    orderNo: string,
    phone: string,
    locale: Locale,
    ip: string | null,
  ): Promise<TrackingDto> {
    const row = await this.find(phone, ip, () =>
      this.prisma.order.findFirst({
        where: { orderNo, contactPhone: phone },
        include: TRACKING_INCLUDE,
      }),
    );
    return toTracking(row, locale);
  }

  /** The detail row behind the public invoice, under the same rule as tracking. */
  invoiceRow(orderNo: string, phone: string, ip: string | null): Promise<DetailRow> {
    return this.find(phone, ip, () =>
      this.prisma.order.findFirst({
        where: { orderNo, contactPhone: phone },
        include: DETAIL_INCLUDE,
      }),
    );
  }

  /** For paying online: the same rule again, so a payment page cannot be opened by order number alone. */
  async orderId(orderNo: string, phone: string, ip: string | null): Promise<string> {
    const row = await this.find(phone, ip, () =>
      this.prisma.order.findFirst({
        where: { orderNo, contactPhone: phone },
        select: { id: true },
      }),
    );
    return row.id;
  }

  async myOrders(
    customerId: string,
    page: number,
    pageSize: number,
  ): Promise<Paginated<CustomerOrderSummary>> {
    const where = { customerId };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.order.findMany({
        where,
        include: LIST_INCLUDE,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.order.count({ where }),
    ]);
    return new Paginated(rows.map(toCustomerSummary), total, page, pageSize);
  }

  async myOrder(customerId: string, orderNo: string, locale: Locale): Promise<TrackingDto> {
    const row = await this.prisma.order.findFirst({
      where: { orderNo, customerId },
      include: TRACKING_INCLUDE,
    });
    if (!row) throw orderNotFound();
    return toTracking(row, locale);
  }
}
