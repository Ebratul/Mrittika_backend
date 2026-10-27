import { describe, expect, it } from 'vitest';

import { plainText } from './sanitize.js';

const BELL = String.fromCharCode(7);
const RIGHT_TO_LEFT_OVERRIDE = String.fromCharCode(0x202e);

describe('plainText', () => {
  it('drops tags, control and bidi characters, and collapses whitespace', () => {
    expect(plainText('<b>খুব</b>   ভালো <script>alert(1)</script>!')).toBe('খুব ভালো alert(1) !');
    expect(plainText(`line one  \n\n  line two${BELL}${RIGHT_TO_LEFT_OVERRIDE}`)).toBe(
      'line one\nline two',
    );
    expect(plainText('<img src=x onerror=alert(1)')).toBe('');
  });
});
