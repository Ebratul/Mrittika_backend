import { describe, expect, it } from 'vitest';

import { passwordProblems } from './password-policy.js';

const owner = { email: 'rahim.uddin@mrittika.example', name: 'Rahim Uddin' };

describe('passwordProblems', () => {
  it('accepts a long, uncommon password', () => {
    expect(passwordProblems('kalo-megh brishti 42', owner)).toEqual([]);
  });

  it('counts characters, not bytes, so Bangla passphrases are fine', () => {
    expect(passwordProblems('আমার সোনার বাংলা', owner)).toEqual([]);
  });

  it.each([
    ['short1234', 'must be at least 10 characters'],
    ['x'.repeat(129), 'must be at most 128 characters'],
    ['Password123', 'is too common'],
    ['aaaaaaaaaaaa', 'is too common'],
    ['RAHIM.UDDIN-secret', 'must not contain your email address'],
    ['uddin-is-cooking', 'must not contain your name'],
  ])('rejects %s', (password, problem) => {
    expect(passwordProblems(password, owner)).toContain(problem);
  });
});
