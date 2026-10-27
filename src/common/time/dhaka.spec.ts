import { describe, expect, it } from 'vitest';

import {
  dateColumn,
  dayOf,
  daysOfMonth,
  dhakaDate,
  dhakaDayRange,
  dhakaMonthRange,
  nextDay,
} from './dhaka.js';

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

describe('business-day columns', () => {
  it('round-trips a day and walks a month', () => {
    expect(dayOf(dateColumn('2026-10-25'))).toBe('2026-10-25');
    expect(nextDay('2026-12-31')).toBe('2027-01-01');
    expect(daysOfMonth('2026-02')).toHaveLength(28);
    expect(daysOfMonth('2028-02').at(-1)).toBe('2028-02-29');
  });
});
