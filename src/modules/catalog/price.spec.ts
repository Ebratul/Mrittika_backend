import { describe, expect, it } from 'vitest';

import { Prisma, ProductKind } from '../../generated/prisma/client.js';
import { adjustPrice, money, priceFromOf } from './price.js';

describe('priceFromOf', () => {
  it('uses basePrice for items and the cheapest active variant for dalas', () => {
    expect(priceFromOf(ProductKind.ITEM, '450.00', [])?.toFixed(2)).toBe('450.00');
    expect(priceFromOf(ProductKind.COMBO, null, [])).toBeNull();
    const variants = [
      { price: '3000.00', isActive: true },
      { price: '900.00', isActive: false },
      { price: '1000.00', isActive: true },
    ];
    expect(priceFromOf(ProductKind.DALA, null, variants)?.toFixed(2)).toBe('1000.00');
    expect(priceFromOf(ProductKind.DALA, null, [{ price: '1.00', isActive: false }])).toBeNull();
  });
});

describe('adjustPrice', () => {
  it.each([
    ['1000.00', 'percent', '10', undefined, '1100.00'],
    ['1499.99', 'percent', '-15', undefined, '1274.99'],
    ['1000.00', 'percent', '7.5', 10, '1080.00'],
    ['1000.00', 'fixed', '-50', undefined, '950.00'],
    ['1002.50', 'fixed', '0', 5, '1005.00'],
    ['40.00', 'fixed', '-100', undefined, '0.00'],
  ] as const)('%s %s %s (round %s) → %s', (price, mode, value, roundTo, expected) => {
    expect(adjustPrice(price, mode, value, roundTo).toFixed(2)).toBe(expected);
  });

  it('stays exact where floats drift', () => {
    expect(adjustPrice('0.10', 'fixed', '0.20').toFixed(2)).toBe('0.30');
    expect(money(new Prisma.Decimal('4675'))).toBe('4675.00');
    expect(money(null)).toBeNull();
  });
});
