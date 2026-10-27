import { describe, expect, it } from 'vitest';

import { parseSetting, PUBLIC_SETTING_KEYS, settingKeySchema } from './settings.registry.js';

describe('settings registry', () => {
  it('knows its keys and keeps private ones off the public list', () => {
    expect(settingKeySchema.safeParse('order.minLeadHours').success).toBe(true);
    expect(settingKeySchema.safeParse('payment.secretKey').success).toBe(false);
    expect(PUBLIC_SETTING_KEYS).not.toContain('accounts.dailySalesTarget');
  });

  it('validates values by type and normalises phone numbers', () => {
    expect(parseSetting('order.minLeadHours', 48)).toBe(48);
    expect(() => parseSetting('order.minLeadHours', '48')).toThrow();
    expect(parseSetting('payment.bkashNumber', '+880 1712-345678')).toBe('01712345678');
    expect(parseSetting('payment.bkashNumber', '')).toBe('');
    expect(parseSetting('accounts.dailySalesTarget', '25000.00')).toBe('25000.00');
    expect(() => parseSetting('order.sameDayAllowed', 'yes')).toThrow();
  });
});
