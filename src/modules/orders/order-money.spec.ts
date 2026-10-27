import { describe, expect, it } from 'vitest';

import { PaymentStatus, Prisma } from '../../generated/prisma/client.js';
import { orderTotal, paymentSummary, refundable } from './order-money.js';

const d = (value: string) => new Prisma.Decimal(value);
const pay = (amount: string, refundOfId: string | null = null) => ({
  amount: d(amount),
  refundOfId,
});

describe('orderTotal', () => {
  it('is provisional until the delivery charge is set (business-rules §2.2)', () => {
    expect(orderTotal(d('4000'), d('0'), null).toFixed(2)).toBe('4000.00');
    expect(orderTotal(d('4000'), d('0'), d('150')).toFixed(2)).toBe('4150.00');
    expect(orderTotal(d('4000.50'), d('100.25'), d('150')).toFixed(2)).toBe('4050.25');
  });
});

describe('paymentSummary', () => {
  const total = d('4150');

  it('follows the worked example: advance 500, then cash 3,650', () => {
    expect(paymentSummary(total, [])).toMatchObject({ status: PaymentStatus.UNPAID });
    const advance = paymentSummary(total, [pay('500')]);
    expect(advance.status).toBe(PaymentStatus.PARTIAL);
    expect(advance.due.toFixed(2)).toBe('3650.00');
    const settled = paymentSummary(total, [pay('500'), pay('3650')]);
    expect(settled.status).toBe(PaymentStatus.PAID);
    expect(settled.paid.toFixed(2)).toBe('4150.00');
    expect(settled.due.toFixed(2)).toBe('0.00');
  });

  it('nets refunds and reports a fully refunded order', () => {
    const partly = paymentSummary(total, [pay('4150'), pay('-150', 'p1')]);
    expect(partly.status).toBe(PaymentStatus.PARTIAL);
    expect(partly.due.toFixed(2)).toBe('150.00');
    expect(paymentSummary(total, [pay('500'), pay('-500', 'p1')]).status).toBe(
      PaymentStatus.REFUNDED,
    );
  });

  it('adds paisa exactly', () => {
    const summary = paymentSummary(d('0.30'), [pay('0.10'), pay('0.20')]);
    expect(summary.status).toBe(PaymentStatus.PAID);
    expect(summary.due.toFixed(2)).toBe('0.00');
  });
});

describe('refundable', () => {
  it('subtracts earlier refunds from the payment', () => {
    expect(refundable(d('500'), []).toFixed(2)).toBe('500.00');
    expect(refundable(d('500'), [{ amount: d('-200') }, { amount: d('-50.50') }]).toFixed(2)).toBe(
      '249.50',
    );
  });
});
