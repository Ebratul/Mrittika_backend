import { describe, expect, it } from 'vitest';

import { linePersons } from './report-math.js';

describe('linePersons', () => {
  it('multiplies dala variants by pieces and takes set menus and events as they are', () => {
    expect(linePersons({ persons: 6, quantity: 2, variantId: 'v1' })).toBe(12);
    expect(linePersons({ persons: 25, quantity: 25, variantId: null })).toBe(25);
    expect(linePersons({ persons: 150, quantity: 1, variantId: null })).toBe(150);
    expect(linePersons({ persons: null, quantity: 3, variantId: null })).toBe(0);
  });
});
