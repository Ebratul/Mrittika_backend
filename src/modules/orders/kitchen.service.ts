import { Injectable } from '@nestjs/common';

import type { StaffPrincipal } from '../../common/auth/principal.js';
import { Clock } from '../../common/time/clock.js';
import { dhakaDate, dhakaDayRange } from '../../common/time/dhaka.js';
import { OrderStatus } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { KitchenOrderDto } from './order.interface.js';
import { KITCHEN_INCLUDE, type KitchenRow, toKitchen } from './order.mappers.js';
import { OrderLifecycleService } from './order-lifecycle.service.js';
import { orderNotFound } from './order-totals.js';

const TO_COOK = [OrderStatus.CONFIRMED, OrderStatus.PREPARING];

/** The kitchen sees what to cook for one Dhaka day and nothing else (orders:read:today). */
@Injectable()
export class KitchenService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly lifecycle: OrderLifecycleService,
    private readonly clock: Clock,
  ) {}

  private today() {
    return dhakaDayRange(dhakaDate(this.clock.now()));
  }

  async orders(): Promise<KitchenOrderDto[]> {
    const { start, end } = this.today();
    const rows = await this.prisma.order.findMany({
      where: { status: { in: TO_COOK }, scheduledAt: { gte: start, lt: end } },
      include: KITCHEN_INCLUDE,
      orderBy: { scheduledAt: 'asc' },
    });
    return rows.map(toKitchen);
  }

  /** Today's orders only, like the list: anything else is not found. */
  async ticketRow(orderId: string): Promise<KitchenRow> {
    const { start, end } = this.today();
    const row = await this.prisma.order.findFirst({
      where: { id: orderId, status: { in: TO_COOK }, scheduledAt: { gte: start, lt: end } },
      include: KITCHEN_INCLUDE,
    });
    if (!row) throw orderNotFound();
    return row;
  }

  async startPreparing(user: StaffPrincipal, orderId: string): Promise<KitchenOrderDto> {
    await this.ticketRow(orderId);
    await this.lifecycle.transition(
      orderId,
      OrderStatus.PREPARING,
      { userId: user.id, role: user.role, riderId: null },
      null,
    );
    return toKitchen(await this.ticketRow(orderId));
  }
}
