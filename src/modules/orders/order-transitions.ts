import { HttpStatus } from '@nestjs/common';

import { Permission, roleHas } from '../../common/auth/permissions.js';
import { AppError } from '../../common/errors/app-error.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import { OrderStatus, type UserRole } from '../../generated/prisma/client.js';

const S = OrderStatus;

/** business-rules §2.3. Anything not listed is rejected. */
const NEXT: Readonly<Record<OrderStatus, readonly OrderStatus[]>> = {
  [S.PENDING_CONFIRMATION]: [S.CONFIRMED, S.CANCELLED],
  [S.CONFIRMED]: [S.PREPARING, S.CANCELLED],
  [S.PREPARING]: [S.OUT_FOR_DELIVERY, S.CANCELLED],
  [S.OUT_FOR_DELIVERY]: [S.DELIVERED, S.CANCELLED],
  [S.DELIVERED]: [],
  [S.CANCELLED]: [],
};

export function isLegal(from: OrderStatus, to: OrderStatus): boolean {
  return NEXT[from].includes(to);
}

export interface TransitionActor {
  role: UserRole;
  /** The Rider row linked to a RIDER account; null for everyone else. */
  riderId: string | null;
}

/**
 * orders:write may make every legal move. KITCHEN (orders:prepare) may start preparing; a rider may mark
 * their own delivery delivered.
 */
export function mayTransition(
  actor: TransitionActor,
  order: { status: OrderStatus; riderId: string | null },
  to: OrderStatus,
): boolean {
  if (roleHas(actor.role, [Permission.OrdersWrite])) return true;
  if (order.status === S.CONFIRMED && to === S.PREPARING)
    return roleHas(actor.role, [Permission.OrdersPrepare]);
  if (order.status === S.OUT_FOR_DELIVERY && to === S.DELIVERED)
    return (
      roleHas(actor.role, [Permission.DeliveriesOwn]) &&
      actor.riderId !== null &&
      actor.riderId === order.riderId
    );
  return false;
}

export function assertLegal(from: OrderStatus, to: OrderStatus): void {
  if (!isLegal(from, to)) {
    throw new AppError(
      ErrorCode.ILLEGAL_TRANSITION,
      `An order cannot move from ${from} to ${to}`,
      HttpStatus.CONFLICT,
      { from, to, allowed: NEXT[from] },
    );
  }
}

/** The guards of business-rules §2.3, checked after the move itself is legal. */
export function assertTransition(
  order: { status: OrderStatus; deliveryCharge: unknown; riderId: string | null },
  to: OrderStatus,
  reason: string | null,
): void {
  assertLegal(order.status, to);
  if (to === S.CONFIRMED && order.deliveryCharge === null) {
    throw new AppError(
      ErrorCode.DELIVERY_CHARGE_REQUIRED,
      'Set the delivery charge before confirming',
      HttpStatus.UNPROCESSABLE_ENTITY,
    );
  }
  if (to === S.OUT_FOR_DELIVERY && order.riderId === null) {
    throw new AppError(
      ErrorCode.RIDER_REQUIRED,
      'Assign a rider before sending the order out',
      HttpStatus.UNPROCESSABLE_ENTITY,
    );
  }
  if (to === S.CANCELLED && !reason?.trim()) {
    throw new AppError(
      ErrorCode.VALIDATION_FAILED,
      'A cancellation needs a reason',
      HttpStatus.BAD_REQUEST,
      [{ path: 'reason', message: 'required' }],
    );
  }
}

/** Orders still open for changes to lines, charges and rider. */
export function isOpen(status: OrderStatus): boolean {
  return status !== S.DELIVERED && status !== S.CANCELLED;
}
