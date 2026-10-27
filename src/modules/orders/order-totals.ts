import { HttpStatus } from '@nestjs/common';

import { AppError } from '../../common/errors/app-error.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { orderTotal, paymentSummary, ZERO } from './order-money.js';

type Tx = Prisma.TransactionClient;

export function orderNotFound(): AppError {
  return new AppError(ErrorCode.NOT_FOUND, 'Order not found', HttpStatus.NOT_FOUND);
}

/**
 * Locks the order row for the rest of the transaction, so two staff members changing the same order
 * (status, charges, payments) apply one after the other.
 */
export async function lockOrder(tx: Tx, orderId: string): Promise<void> {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "Order" WHERE "id" = ${orderId}::uuid FOR UPDATE`;
  if (rows.length === 0) throw orderNotFound();
}

export interface ChargeChanges {
  deliveryCharge?: Prisma.Decimal;
  discount?: Prisma.Decimal;
}

/**
 * Recomputes subtotal, total and paymentStatus from the lines and live payments, inside the caller's
 * transaction. New charges are written in the same UPDATE: the total formula is a row check, so the
 * charges and the total can never be stored in separate statements.
 */
export async function refreshTotals(
  tx: Tx,
  orderId: string,
  changes: ChargeChanges = {},
): Promise<void> {
  const order = await tx.order.findUniqueOrThrow({
    where: { id: orderId },
    include: {
      items: { select: { lineTotal: true } },
      payments: { where: { deletedAt: null }, select: { amount: true, refundOfId: true } },
    },
  });
  const deliveryCharge = changes.deliveryCharge ?? order.deliveryCharge;
  const discount = changes.discount ?? order.discount;
  const subtotal = order.items.reduce((sum, item) => sum.plus(item.lineTotal), ZERO);
  if (discount.gt(subtotal.plus(deliveryCharge ?? ZERO))) {
    throw new AppError(
      ErrorCode.UNPROCESSABLE,
      'The discount is larger than the order',
      HttpStatus.UNPROCESSABLE_ENTITY,
      [{ path: 'discount', message: 'at most subtotal + delivery charge' }],
    );
  }
  const total = orderTotal(subtotal, discount, deliveryCharge);
  const summary = paymentSummary(total, order.payments);
  // Lowering the total below what was paid would leave a negative due; the money goes back as a refund first.
  if (summary.due.lt(ZERO)) {
    throw new AppError(
      ErrorCode.UNPROCESSABLE,
      `The new total ${total.toFixed(2)} is below the ${summary.paid.toFixed(2)} already paid; refund the difference first`,
      HttpStatus.UNPROCESSABLE_ENTITY,
      { total: total.toFixed(2), paid: summary.paid.toFixed(2) },
    );
  }
  await tx.order.update({
    where: { id: orderId },
    data: {
      deliveryCharge,
      discount,
      subtotal,
      total,
      paymentStatus: summary.status,
    },
  });
}
