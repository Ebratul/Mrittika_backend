import { describe, expect, it } from 'vitest';

import { formatTaka } from './money.js';

describe('formatTaka', () => {
  it('groups thousands, lakhs and crores', () => {
    expect(formatTaka('150', 'en')).toBe('৳150');
    expect(formatTaka('4150.00', 'en')).toBe('৳4,150');
    expect(formatTaka('120000', 'en')).toBe('৳1,20,000');
    expect(formatTaka('12345678.5', 'en')).toBe('৳1,23,45,678.50');
  });

  it('writes Bangla digits in Bangla', () => {
    expect(formatTaka('4150', 'bn')).toBe('৳৪,১৫০');
    expect(formatTaka('3650.25', 'bn')).toBe('৳৩,৬৫০.২৫');
  });

  it('marks refunds', () => {
    expect(formatTaka('-500', 'en')).toBe('−৳500');
  });
});
