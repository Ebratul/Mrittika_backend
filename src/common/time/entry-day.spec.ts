import { describe, expect, it } from 'vitest';

import { assertEntryDay, CORRECTION_DAYS } from './entry-day.js';

describe('assertEntryDay', () => {
  it('accepts today and up to a week back, refuses the future and older days', () => {
    expect(CORRECTION_DAYS).toBe(7);
    for (const day of ['2026-10-27', '2026-10-20']) {
      expect(() => {
        assertEntryDay(day, '2026-10-27');
      }).not.toThrow();
    }
    expect(() => {
      assertEntryDay('2026-10-28', '2026-10-27');
    }).toThrow(/future/);
    expect(() => {
      assertEntryDay('2026-10-19', '2026-10-27', 'lines.date');
    }).toThrow(
      expect.objectContaining({
        details: [{ path: 'lines.date', message: 'at most 7 days back' }],
      }) as Error,
    );
  });
});
