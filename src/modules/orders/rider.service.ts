import { HttpStatus, Injectable } from '@nestjs/common';

import type { StaffPrincipal } from '../../common/auth/principal.js';
import { AppError } from '../../common/errors/app-error.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import { Clock } from '../../common/time/clock.js';
import { dhakaDate, dhakaDayRange } from '../../common/time/dhaka.js';
import { OrderStatus, PaymentMethod } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { PaymentDto, RiderDeliveryDto } from './order.interface.js';
import { RIDER_INCLUDE, toRiderDelivery } from './order.mappers.js';
import { OrderLifecycleService } from './order-lifecycle.service.js';
import { orderNotFound } from './order-totals.js';
import { PaymentsService } from './payments.service.js';

const ON_ROUTE = [
  OrderStatus.CONFIRMED,
  OrderStatus.PREPARING,
  OrderStatus.OUT_FOR_DELIVERY,
  OrderStatus.DELIVERED,
];

/** A rider's own deliveries. Every query carries riderId, so another rider's order is simply not found. */
@Injectable()
export class RiderService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly lifecycle: OrderLifecycleService,
    private readonly payments: PaymentsService,
    private readonly clock: Clock,
  ) {}

  private async riderIdOf(user: StaffPrincipal): Promise<string> {
    const row = await this.prisma.db.user.findUnique({
      where: { id: user.id },
      select: { riderId: true },
    });
    if (!row?.riderId) {
      throw new AppError(
        ErrorCode.FORBIDDEN,
        'This account is not linked to a rider',
        HttpStatus.FORBIDDEN,
      );
    }
    return row.riderId;
  }

  async deliveries(user: StaffPrincipal, day?: string): Promise<RiderDeliveryDto[]> {
    const riderId = await this.riderIdOf(user);
    const { start, end } = dhakaDayRange(day ?? dhakaDate(this.clock.now()));
    const rows = await this.prisma.order.findMany({
      where: { riderId, status: { in: ON_ROUTE }, scheduledAt: { gte: start, lt: end } },
      include: RIDER_INCLUDE,
      orderBy: { scheduledAt: 'asc' },
    });
    return rows.map(toRiderDelivery);
  }

  private async own(user: StaffPrincipal, orderId: string) {
    const riderId = await this.riderIdOf(user);
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, riderId },
      select: { id: true },
    });
    if (!order) throw orderNotFound();
    return riderId;
  }

  async markDelivered(user: StaffPrincipal, orderId: string): Promise<RiderDeliveryDto> {
    const riderId = await this.own(user, orderId);
    await this.lifecycle.transition(
      orderId,
      OrderStatus.DELIVERED,
      { userId: user.id, role: user.role, riderId },
      null,
    );
    return this.one(orderId);
  }

  /** Cash in hand at the door: a CASH payment received by the rider's account. */
  async collectCash(
    user: StaffPrincipal,
    orderId: string,
    amount: string,
    note: string | null,
  ): Promise<PaymentDto> {
    await this.own(user, orderId);
    const order = await this.prisma.order.findUniqueOrThrow({
      where: { id: orderId },
      select: { status: true },
    });
    if (order.status !== OrderStatus.OUT_FOR_DELIVERY && order.status !== OrderStatus.DELIVERED) {
      throw new AppError(ErrorCode.CONFLICT, 'Cash is collected on delivery', HttpStatus.CONFLICT);
    }
    return this.payments.record(orderId, {
      method: PaymentMethod.CASH,
      amount,
      isAdvance: false,
      trxId: null,
      receivedAt: this.clock.now(),
      note,
      receivedById: user.id,
    });
  }

  private async one(orderId: string): Promise<RiderDeliveryDto> {
    return toRiderDelivery(
      await this.prisma.order.findUniqueOrThrow({ where: { id: orderId }, include: RIDER_INCLUDE }),
    );
  }
}
