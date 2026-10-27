import { describe, expect, it } from 'vitest';

import { durationToMs } from './duration.js';

describe('durationToMs', () => {
  it.each([
    ['30s', 30_000],
    ['15m', 900_000],
    ['2h', 7_200_000],
    ['7d', 604_800_000],
  ])('%s', (input, expected) => {
    expect(durationToMs(input)).toBe(expected);
  });

  it('rejects anything else', () => {
    expect(() => durationToMs('15')).toThrow(/Invalid duration/);
    expect(() => durationToMs('1w')).toThrow(/Invalid duration/);
  });
});
