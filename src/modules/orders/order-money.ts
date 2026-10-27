import { PaymentStatus, Prisma } from '../../generated/prisma/client.js';

type Decimal = Prisma.Decimal;

export const ZERO = new Prisma.Decimal(0);

/** total = subtotal − discount + deliveryCharge (business-rules §2.2); provisional while the charge is null. */
export function orderTotal(
  subtotal: Decimal,
  discount: Decimal,
  deliveryCharge: Decimal | null,
): Decimal {
  return subtotal.minus(discount).plus(deliveryCharge ?? ZERO);
}

export interface PaymentLine {
  amount: Decimal;
  refundOfId: string | null;
}

export interface PaymentSummary {
  paid: Decimal;
  due: Decimal;
  status: PaymentStatus;
}

/** paid = Σ amount (refunds are negative rows), due = total − paid; the status follows from both. */
export function paymentSummary(total: Decimal, payments: readonly PaymentLine[]): PaymentSummary {
  const paid = payments.reduce((sum, payment) => sum.plus(payment.amount), ZERO);
  const refunded = payments.some((payment) => payment.refundOfId !== null);
  let status: PaymentStatus;
  if (refunded && paid.lte(ZERO)) status = PaymentStatus.REFUNDED;
  else if (paid.lte(ZERO)) status = PaymentStatus.UNPAID;
  else if (paid.lt(total)) status = PaymentStatus.PARTIAL;
  else status = PaymentStatus.PAID;
  return { paid, due: total.minus(paid), status };
}

/** What is left to refund of one payment: its amount minus the refunds already made against it. */
export function refundable(amount: Decimal, refunds: readonly { amount: Decimal }[]): Decimal {
  return refunds.reduce((left, refund) => left.plus(refund.amount), amount);
}
