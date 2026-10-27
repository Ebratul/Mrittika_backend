import { describe, expect, it } from 'vitest';

import { Prisma, StockMovementType } from '../../generated/prisma/client.js';
import { signedQuantity, stockRow, stockValue } from './stock-math.js';

const d = (value: string) => new Prisma.Decimal(value);
const T = StockMovementType;

describe('stockRow', () => {
  it('reproduces the stock sheet: Chicken Roast 13 + 160 − 63 = 110, value ৳4,675.00', () => {
    const row = stockRow(d('13'), [
      { type: T.PURCHASE, quantity: d('160') },
      { type: T.CONSUMPTION, quantity: d('-63') },
    ]);
    expect(
      Object.fromEntries(
        Object.entries(row).map(([key, value]: [string, Prisma.Decimal]) => [
          key,
          value.toFixed(3),
        ]),
      ),
    ).toEqual({
      opening: '13.000',
      purchase: '160.000',
      total: '173.000',
      consumption: '63.000',
      waste: '0.000',
      adjustment: '0.000',
      closing: '110.000',
    });
    expect(stockValue(row.closing, d('42.50')).toFixed(2)).toBe('4675.00');
  });

  it('subtracts waste, applies signed adjustments and counts same-day openings', () => {
    const row = stockRow(d('0'), [
      { type: T.OPENING, quantity: d('11.7') },
      { type: T.WASTE, quantity: d('-0.2') },
      { type: T.ADJUSTMENT, quantity: d('-0.5') },
      { type: T.ADJUSTMENT, quantity: d('1') },
    ]);
    expect(row.opening.toFixed(3)).toBe('11.700');
    expect(row.closing.toFixed(3)).toBe('12.000');
  });
});

describe('signedQuantity', () => {
  it('stores consumption and waste negative, the rest as given', () => {
    expect(signedQuantity(T.CONSUMPTION, d('63')).toFixed(0)).toBe('-63');
    expect(signedQuantity(T.WASTE, d('-2')).toFixed(0)).toBe('-2');
    expect(signedQuantity(T.ADJUSTMENT, d('-2')).toFixed(0)).toBe('-2');
    expect(signedQuantity(T.OPENING, d('5')).toFixed(0)).toBe('5');
  });
  it('rounds stock value half up to paisa', () => {
    expect(stockValue(d('1.235'), d('10')).toFixed(2)).toBe('12.35');
    expect(stockValue(d('0.333'), d('1.5')).toFixed(2)).toBe('0.50');
  });
});
