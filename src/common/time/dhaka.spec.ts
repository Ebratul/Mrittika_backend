import { describe, expect, it } from 'vitest';

import { dhakaDate, dhakaDayRange, dhakaMonthRange } from './dhaka.js';

describe('Dhaka business days', () => {
  it('puts 20:00 UTC on the next Dhaka day', () => {
    expect(dhakaDate(new Date('2026-10-27T17:59:59.999Z'))).toBe('2026-10-27');
    expect(dhakaDate(new Date('2026-10-27T18:00:00.000Z'))).toBe('2026-10-28');
  });

  it('gives a day as [18:00 UTC the day before, 18:00 UTC)', () => {
    expect(dhakaDayRange('2026-10-28')).toEqual({
      start: new Date('2026-10-27T18:00:00.000Z'),
      end: new Date('2026-10-28T18:00:00.000Z'),
    });
  });

  it('gives a month across the year boundary', () => {
    expect(dhakaMonthRange('2026-12')).toEqual({
      start: new Date('2026-11-30T18:00:00.000Z'),
      end: new Date('2026-12-31T18:00:00.000Z'),
    });
  });
});
