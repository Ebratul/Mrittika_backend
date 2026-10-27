import { HttpStatus, Injectable } from '@nestjs/common';

import { AppError } from '../../common/errors/app-error.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import { Clock } from '../../common/time/clock.js';
import {
  BookingStatus,
  OrderStatus,
  type Prisma,
  type UserRole,
} from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditContext } from '../audit/audit-context.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { lockOrder } from './order-totals.js';
import { assertLegal, assertTransition, mayTransition } from './order-transitions.js';

export interface LifecycleActor {
  userId: string;
  role: UserRole;
  riderId: string | null;
}

const MESSAGE: Partial<
  Record<OrderStatus, 'order.confirmed' | 'order.out_for_delivery' | 'order.delivered'>
> = {
  [OrderStatus.CONFIRMED]: 'order.confirmed',
  [OrderStatus.OUT_FOR_DELIVERY]: 'order.out_for_delivery',
  [OrderStatus.DELIVERED]: 'order.delivered',
};

/** The only writer of Order.status (business-rules §2.3): legal moves, guards, history, audit, messages. */
@Injectable()
export class OrderLifecycleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditContext,
    private readonly notifications: NotificationsService,
    private readonly clock: Clock,
  ) {}

  /**
   * The move itself, inside the caller's transaction (booking cancellation uses it). Order: legality (409)
   * before the role (403), so a rider tapping "delivered" twice hears that it already is, then the guards.
   */
  async apply(
    tx: Prisma.TransactionClient,
    orderId: string,
    to: OrderStatus,
    actor: LifecycleActor,
    note: string | null,
  ): Promise<OrderStatus> {
    await lockOrder(tx, orderId);
    const order = await tx.order.findUniqueOrThrow({ where: { id: orderId } });
    assertLegal(order.status, to);
    if (!mayTransition(actor, order, to)) {
      throw new AppError(
        ErrorCode.FORBIDDEN,
        `Your role cannot move an order to ${to}`,
        HttpStatus.FORBIDDEN,
      );
    }
    assertTransition(order, to, note);
    const now = this.clock.now();
    await tx.order.update({
      where: { id: orderId },
      data: {
        status: to,
        ...(to === OrderStatus.CONFIRMED && { confirmedAt: now }),
        ...(to === OrderStatus.DELIVERED && { deliveredAt: now }),
        ...(to === OrderStatus.CANCELLED && { cancelledAt: now, cancelReason: note }),
      },
    });
    await tx.orderStatusHistory.create({
      data: { orderId, fromStatus: order.status, toStatus: to, changedById: actor.userId, note },
    });
    // An event order cancelled on its own takes its confirmed booking with it.
    if (to === OrderStatus.CANCELLED && order.eventBookingId) {
      await tx.eventBooking.updateMany({
        where: { id: order.eventBookingId, status: BookingStatus.CONFIRMED },
        data: { status: BookingStatus.CANCELLED, cancelReason: note, cancelledAt: now },
      });
    }
    return order.status;
  }

  async transition(
    orderId: string,
    to: OrderStatus,
    actor: LifecycleActor,
    note: string | null,
  ): Promise<void> {
    const from = await this.prisma.$transaction((tx) => this.apply(tx, orderId, to, actor, note));
    this.audit.setEntityId(orderId);
    this.audit.setBefore({ status: from });
    this.audit.setAfter({ status: to, note });
    const message = MESSAGE[to];
    if (message) await this.notifications.order(message, orderId);
  }
}
