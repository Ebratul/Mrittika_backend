import { describe, expect, it } from 'vitest';

import { pick, pickOptional } from './locale.js';

describe('pick', () => {
  it('uses English when asked and present, Bangla otherwise', () => {
    expect(pick('en', 'বিফ শাহী ডালা', 'Beef Shahi Dala')).toBe('Beef Shahi Dala');
    expect(pick('en', 'বিফ শাহী ডালা', null)).toBe('বিফ শাহী ডালা');
    expect(pick('en', 'বিফ শাহী ডালা', '   ')).toBe('বিফ শাহী ডালা');
    expect(pick('bn', 'বিফ শাহী ডালা', 'Beef Shahi Dala')).toBe('বিফ শাহী ডালা');
  });

  it('keeps optional text optional', () => {
    expect(pickOptional('en', null, null)).toBeNull();
    expect(pickOptional('en', 'বর্ণনা', null)).toBe('বর্ণনা');
    expect(pickOptional('bn', null, 'Description')).toBeNull();
  });
});
