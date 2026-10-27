import { describe, expect, it } from 'vitest';

import {
  hmacSha256Hex,
  randomOtp,
  randomToken,
  safeEqualHex,
  sha256Hex,
  temporaryPassword,
} from './crypto.js';

describe('crypto helpers', () => {
  it('hashes with sha256 and HMAC-SHA256 (RFC 4231 test case 2)', () => {
    expect(sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    expect(hmacSha256Hex('Jefe', 'what do ya want for nothing?')).toBe(
      '5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843',
    );
  });

  it('compares digests in constant time and treats length mismatches as unequal', () => {
    const digest = sha256Hex('x');
    expect(safeEqualHex(digest, sha256Hex('x'))).toBe(true);
    expect(safeEqualHex(digest, sha256Hex('y'))).toBe(false);
    expect(safeEqualHex(digest, digest.slice(0, 10))).toBe(false);
    expect(safeEqualHex('', '')).toBe(false);
  });

  it('creates 32-byte base64url tokens that do not repeat', () => {
    const tokens = new Set(Array.from({ length: 100 }, () => randomToken()));
    expect(tokens.size).toBe(100);
    for (const token of tokens) expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('creates six-digit codes including leading zeros', () => {
    for (let i = 0; i < 200; i += 1) expect(randomOtp()).toMatch(/^\d{6}$/);
  });

  it('creates temporary passwords without look-alike characters', () => {
    const password = temporaryPassword();
    expect(password).toHaveLength(16);
    expect(password).not.toMatch(/[0O1lI]/);
  });
});
