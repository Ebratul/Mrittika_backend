import { describe, expect, it } from 'vitest';

import { assertLeadTime, earliestAllowed } from './lead-time.js';

// 2026-10-27 10:00 in Dhaka.
const now = new Date('2026-10-27T04:00:00.000Z');
const at = (iso: string) => new Date(iso);
const rules = { minLeadHours: 24, sameDayAllowed: false };

describe('assertLeadTime', () => {
  it('accepts an order 24 hours or more ahead', () => {
    expect(() => {
      assertLeadTime(at('2026-10-28T04:00:00.000Z'), now, rules);
    }).not.toThrow();
  });

  it('rejects less notice than minLeadHours with the earliest allowed time', () => {
    expect(() => {
      assertLeadTime(at('2026-10-28T03:59:00.000Z'), now, rules);
    }).toThrow(
      expect.objectContaining({
        code: 'LEAD_TIME',
        details: expect.objectContaining({ earliest: '2026-10-28T04:00:00.000Z' }) as unknown,
      }) as Error,
    );
  });

  it('applies the same-day rule on the Dhaka date', () => {
    const shortNotice = { minLeadHours: 2, sameDayAllowed: false };
    // 21:00 Dhaka today.
    expect(() => {
      assertLeadTime(at('2026-10-27T15:00:00.000Z'), now, shortNotice);
    }).toThrow(/Same-day/);
    // 00:30 Dhaka tomorrow, although still the 27th in UTC.
    expect(() => {
      assertLeadTime(at('2026-10-27T18:30:00.000Z'), now, shortNotice);
    }).not.toThrow();
    expect(() => {
      assertLeadTime(at('2026-10-27T15:00:00.000Z'), now, { ...shortNotice, sameDayAllowed: true });
    }).not.toThrow();
  });

  it('rejects dates more than 180 days ahead', () => {
    expect(() => {
      assertLeadTime(at('2027-06-01T04:00:00.000Z'), now, rules);
    }).toThrow(/180 days/);
  });
});

describe('earliestAllowed', () => {
  it('moves a same-day earliest time to the start of tomorrow when same-day orders are off', () => {
    const rules = { minLeadHours: 4, sameDayAllowed: false };
    expect(earliestAllowed(now, rules)).toEqual(new Date('2026-10-27T18:00:00.000Z'));
    expect(() => {
      assertLeadTime(earliestAllowed(now, rules), now, rules);
    }).not.toThrow();
    expect(earliestAllowed(now, { ...rules, sameDayAllowed: true })).toEqual(
      new Date('2026-10-27T08:00:00.000Z'),
    );
    expect(earliestAllowed(now, { minLeadHours: 24, sameDayAllowed: false })).toEqual(
      new Date('2026-10-28T04:00:00.000Z'),
    );
  });
});
