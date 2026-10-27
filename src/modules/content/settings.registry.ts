import { z } from 'zod';

import { moneySchema } from '../../common/dto/fields.js';
import { bdPhoneSchema } from '../../common/phone/bd-phone.js';

const optionalPhone = z.union([z.literal(''), bdPhoneSchema]);

/**
 * Every setting the API knows, with its type, default and whether the website may read it. Keys outside
 * this registry are rejected (ADR 0006: string keys, closed set in code).
 */
export const SETTINGS = {
  'payment.bkashNumber': { schema: optionalPhone, defaultValue: '', public: true },
  'payment.nagadNumber': { schema: optionalPhone, defaultValue: '', public: true },
  'order.minLeadHours': { schema: z.int().min(0).max(168), defaultValue: 24, public: true },
  'order.sameDayAllowed': { schema: z.boolean(), defaultValue: false, public: true },
  'accounts.dailySalesTarget': {
    schema: moneySchema.nullable(),
    defaultValue: null,
    public: false,
  },
} as const;

export type SettingKey = keyof typeof SETTINGS;
export const SETTING_KEYS = Object.keys(SETTINGS) as [SettingKey, ...SettingKey[]];
export const PUBLIC_SETTING_KEYS = SETTING_KEYS.filter((key) => SETTINGS[key].public);

export const settingKeySchema = z.enum(SETTING_KEYS);

export function parseSetting(key: SettingKey, value: unknown): unknown {
  return SETTINGS[key].schema.parse(value);
}
