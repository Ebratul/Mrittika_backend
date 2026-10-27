import { describe, expect, it } from 'vitest';

import { readCookie } from './cookies.js';

describe('readCookie', () => {
  it('finds a cookie among others', () => {
    expect(readCookie('a=1; mcs_rt=abc_-9; b=2', 'mcs_rt')).toBe('abc_-9');
  });

  it('decodes percent-encoding and ignores prefixes of other names', () => {
    expect(readCookie('mcs_rtx=1; mcs_rt=a%20b', 'mcs_rt')).toBe('a b');
  });

  it('returns undefined when missing or malformed', () => {
    expect(readCookie(undefined, 'x')).toBeUndefined();
    expect(readCookie('novalue; y=1', 'x')).toBeUndefined();
    expect(readCookie('x=%E0%A4%A', 'x')).toBeUndefined();
  });
});
