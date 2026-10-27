import { describe, expect, it } from 'vitest';

import { slugify, slugSource, transliterateBangla, uniqueSlug } from './slug.js';

describe('transliterateBangla', () => {
  it.each([
    ['বিফ শাহী ডালা', 'bif shahi dala'],
    ['খানদানি', 'khandani'],
    ['মেজবানি পোলাও', 'mejbani polao'],
    ['চিংড়ি', 'chingri'],
    ['কাচ্চি', 'kachchi'],
    ['৬ জনের', '6 joner'],
  ])('%s → %s', (bn, latin) => {
    expect(transliterateBangla(bn)).toBe(latin);
  });
});

describe('slugify', () => {
  it('prefers clean Latin and transliterates Bangla', () => {
    expect(slugify('Beef Shahi Dala')).toBe('beef-shahi-dala');
    expect(slugify('ভাত / বিরিয়ানি / পোলাও')).toBe('bhat-biriyani-polao');
    expect(slugify('  Café — Set #1 ')).toBe('cafe-set-1');
    expect(slugify('x'.repeat(100))).toHaveLength(80);
  });

  it('takes the English name when there is one', () => {
    expect(slugSource('বিফ শাহী ডালা', 'Beef Shahi Dala')).toBe('Beef Shahi Dala');
    expect(slugSource('বিফ শাহী ডালা', ' ')).toBe('বিফ শাহী ডালা');
  });
});

describe('uniqueSlug', () => {
  it('suffixes until free', async () => {
    const taken = new Set(['dala', 'dala-2']);
    await expect(uniqueSlug('dala', (slug) => Promise.resolve(taken.has(slug)))).resolves.toBe(
      'dala-3',
    );
    await expect(uniqueSlug('', () => Promise.resolve(false))).resolves.toBe('item');
  });
});
