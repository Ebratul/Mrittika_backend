import { describe, expect, it } from 'vitest';

import { Prisma } from '../../generated/prisma/client.js';
import { redactForAudit } from './redact.js';

describe('redactForAudit', () => {
  it('removes secrets at any depth and masks phone numbers', () => {
    const value = {
      id: 'u1',
      email: 'a@b.co',
      passwordHash: '$argon2id$...',
      temporaryPassword: 'abc',
      phone: '01712345678',
      nested: { accessToken: 'x', refreshToken: 'y', contactPhone: '01812345678', code: '123456' },
      list: [{ tokenHash: 'h', name: 'n' }],
    };
    expect(redactForAudit(value)).toEqual({
      id: 'u1',
      email: 'a@b.co',
      phone: '017****5678',
      nested: { contactPhone: '018****5678' },
      list: [{ name: 'n' }],
    });
  });

  it('serialises dates and decimals and keeps undefined as undefined', () => {
    expect(
      redactForAudit({ at: new Date('2026-10-27T00:00:00Z'), amount: new Prisma.Decimal('42.50') }),
    ).toEqual({ at: '2026-10-27T00:00:00.000Z', amount: '42.5' });
    expect(redactForAudit(undefined)).toBeUndefined();
    expect(redactForAudit(null)).toBeNull();
  });
});
