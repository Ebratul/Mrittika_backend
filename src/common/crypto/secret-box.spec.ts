import { describe, expect, it } from 'vitest';

import { openSecret, sealSecret } from './secret-box.js';

const SECRET = 's'.repeat(32);

describe('secret box', () => {
  it('opens what it sealed, with a fresh result each time', () => {
    const sealed = sealSecret(SECRET, 'apiKey', 'sk-test-১২৩');
    expect(openSecret(SECRET, 'apiKey', sealed)).toBe('sk-test-১২৩');
    expect(sealed).not.toContain('sk-test');
    expect(sealSecret(SECRET, 'apiKey', 'sk-test-১২৩')).not.toBe(sealed);
  });

  it('answers null for another secret, another name or a changed value', () => {
    const sealed = sealSecret(SECRET, 'apiKey', 'value');
    const flipped = sealed.slice(0, 10) + (sealed[10] === 'A' ? 'B' : 'A') + sealed.slice(11);
    expect(openSecret('t'.repeat(32), 'apiKey', sealed)).toBeNull();
    expect(openSecret(SECRET, 'embeddingApiKey', sealed)).toBeNull();
    for (const broken of [flipped, '', 'v1.', 'v2.abc', sealed.slice(0, 20)])
      expect(openSecret(SECRET, 'apiKey', broken)).toBeNull();
  });
});
