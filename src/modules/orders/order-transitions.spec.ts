import { describe, expect, it } from 'vitest';

import { OrderStatus, UserRole } from '../../generated/prisma/client.js';
import { assertTransition, isLegal, isOpen, mayTransition } from './order-transitions.js';

const S = OrderStatus;
const ALL = Object.values(OrderStatus);
const LEGAL = new Set([
  'PENDING_CONFIRMATION>CONFIRMED',
  'CONFIRMED>PREPARING',
  'PREPARING>OUT_FOR_DELIVERY',
  'OUT_FOR_DELIVERY>DELIVERED',
  'PENDING_CONFIRMATION>CANCELLED',
  'CONFIRMED>CANCELLED',
  'PREPARING>CANCELLED',
  'OUT_FOR_DELIVERY>CANCELLED',
]);

describe('isLegal', () => {
  it.each(ALL.flatMap((from) => ALL.map((to) => [from, to] as const)))('%s → %s', (from, to) => {
    expect(isLegal(from, to)).toBe(LEGAL.has(`${from}>${to}`));
  });
});

describe('mayTransition', () => {
  const order = (status: OrderStatus, riderId: string | null = 'rider-1') => ({ status, riderId });
  const staff = (role: UserRole) => ({ role, riderId: null });

  it('lets orders:write make every move', () => {
    for (const role of [UserRole.SUPER_ADMIN, UserRole.MANAGER])
      for (const pair of LEGAL) {
        const [from, to] = pair.split('>') as [OrderStatus, OrderStatus];
        expect(mayTransition(staff(role), order(from), to), `${role} ${pair}`).toBe(true);
      }
  });

  it('lets the kitchen only start preparing', () => {
    const kitchen = staff(UserRole.KITCHEN);
    expect(mayTransition(kitchen, order(S.CONFIRMED), S.PREPARING)).toBe(true);
    expect(mayTransition(kitchen, order(S.PENDING_CONFIRMATION), S.CONFIRMED)).toBe(false);
    expect(mayTransition(kitchen, order(S.PREPARING), S.OUT_FOR_DELIVERY)).toBe(false);
    expect(mayTransition(kitchen, order(S.CONFIRMED), S.CANCELLED)).toBe(false);
  });

  it('lets a rider deliver only their own order', () => {
    const rider = { role: UserRole.RIDER, riderId: 'rider-1' };
    expect(mayTransition(rider, order(S.OUT_FOR_DELIVERY), S.DELIVERED)).toBe(true);
    expect(mayTransition(rider, order(S.OUT_FOR_DELIVERY, 'rider-2'), S.DELIVERED)).toBe(false);
    expect(mayTransition(rider, order(S.OUT_FOR_DELIVERY, null), S.DELIVERED)).toBe(false);
    expect(
      mayTransition(
        { role: UserRole.RIDER, riderId: null },
        order(S.OUT_FOR_DELIVERY, null),
        S.DELIVERED,
      ),
    ).toBe(false);
    expect(mayTransition(rider, order(S.OUT_FOR_DELIVERY), S.CANCELLED)).toBe(false);
    expect(mayTransition(rider, order(S.CONFIRMED), S.PREPARING)).toBe(false);
  });

  it('gives accountants no moves', () => {
    for (const pair of LEGAL) {
      const [from, to] = pair.split('>') as [OrderStatus, OrderStatus];
      expect(mayTransition(staff(UserRole.ACCOUNTANT), order(from), to)).toBe(false);
    }
  });
});

describe('assertTransition', () => {
  const base = { deliveryCharge: '150.00', riderId: 'rider-1' };

  it('rejects moves outside the table with 409', () => {
    expect(() => {
      assertTransition({ ...base, status: S.DELIVERED }, S.CANCELLED, 'late');
    }).toThrow(expect.objectContaining({ code: 'ILLEGAL_TRANSITION' }) as Error);
    expect(() => {
      assertTransition({ ...base, status: S.PENDING_CONFIRMATION }, S.PREPARING, null);
    }).toThrow(expect.objectContaining({ code: 'ILLEGAL_TRANSITION' }) as Error);
  });

  it('needs a delivery charge to confirm and a rider to go out', () => {
    expect(() => {
      assertTransition(
        { ...base, deliveryCharge: null, status: S.PENDING_CONFIRMATION },
        S.CONFIRMED,
        null,
      );
    }).toThrow(expect.objectContaining({ code: 'DELIVERY_CHARGE_REQUIRED' }) as Error);
    expect(() => {
      assertTransition({ ...base, riderId: null, status: S.PREPARING }, S.OUT_FOR_DELIVERY, null);
    }).toThrow(expect.objectContaining({ code: 'RIDER_REQUIRED' }) as Error);
    expect(() => {
      assertTransition({ ...base, status: S.PREPARING }, S.OUT_FOR_DELIVERY, null);
    }).not.toThrow();
  });

  it('needs a reason to cancel, also when the rider is on the way', () => {
    expect(() => {
      assertTransition({ ...base, status: S.OUT_FOR_DELIVERY }, S.CANCELLED, '  ');
    }).toThrow(expect.objectContaining({ code: 'VALIDATION_FAILED' }) as Error);
    expect(() => {
      assertTransition(
        { ...base, status: S.OUT_FOR_DELIVERY },
        S.CANCELLED,
        'customer unreachable',
      );
    }).not.toThrow();
  });
});

describe('isOpen', () => {
  it('closes delivered and cancelled orders', () => {
    expect(ALL.filter(isOpen)).toEqual([
      S.PENDING_CONFIRMATION,
      S.CONFIRMED,
      S.PREPARING,
      S.OUT_FOR_DELIVERY,
    ]);
  });
});
