import { describe, expect, it } from 'vitest';

import { bdPhoneSchema, maskPhone, normalizeBdPhone } from './bd-phone.js';

describe('normalizeBdPhone', () => {
  it.each([
    ['01712345678', '01712345678'],
    ['+8801712345678', '01712345678'],
    ['8801712345678', '01712345678'],
    ['+880 1712-345678', '01712345678'],
    ['017.1234.5678', '01712345678'],
    ['(017) 12 345 678', '01712345678'],
    ['০১৭১২৩৪৫৬৭৮', '01712345678'],
    ['+৮৮০ ১৯১২-৩৪৫৬৭৮', '01912345678'],
    ['  01312345678 ', '01312345678'],
  ])('%s → %s', (input, expected) => {
    expect(normalizeBdPhone(input)).toBe(expected);
  });

  it.each(['0171234567', '017123456789', '01212345678', '1712345678', '+8811712345678', 'abc', ''])(
    'rejects %s',
    (input) => {
      expect(normalizeBdPhone(input)).toBeNull();
    },
  );
});

describe('bdPhoneSchema', () => {
  it('normalises valid input and rejects the rest', () => {
    expect(bdPhoneSchema.parse('+880 1712-345678')).toBe('01712345678');
    expect(bdPhoneSchema.safeParse('12345').success).toBe(false);
  });
});

describe('maskPhone', () => {
  it('keeps the operator prefix and the last four digits', () => {
    expect(maskPhone('01712345678')).toBe('017****5678');
    expect(maskPhone('123')).toBe('****');
  });
});
