import { describe, expect, it } from 'vitest';

import { Prisma } from '../../generated/prisma/client.js';
import { lineTotal } from './purchase-math.js';

const d = (value: string) => new Prisma.Decimal(value);

describe('lineTotal', () => {
  it('rounds half up to paisa', () => {
    expect(lineTotal(d('160'), d('42.50')).toFixed(2)).toBe('6800.00');
    expect(lineTotal(d('1.235'), d('10')).toFixed(2)).toBe('12.35');
    expect(lineTotal(d('0.333'), d('70')).toFixed(2)).toBe('23.31');
    expect(lineTotal(d('2.5'), d('0.01')).toFixed(2)).toBe('0.03');
  });
});
