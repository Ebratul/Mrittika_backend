import { z } from 'zod';

/** Money crosses the API as a decimal string with at most two places ("1500.00"), never a float. */
export const moneySchema = z
  .string()
  .regex(/^\d{1,10}(\.\d{1,2})?$/, 'must be an amount such as 1500 or 1500.50')
  .meta({ example: '1500.00' });

export const positiveMoneySchema = moneySchema.refine(
  (value) => !/^0+(\.0+)?$/.test(value),
  'must be more than zero',
);

export const signedMoneySchema = z
  .string()
  .regex(/^-?\d{1,10}(\.\d{1,2})?$/, 'must be an amount such as -50 or 120.50')
  .meta({ example: '-50.00' });

export const booleanQuery = z.enum(['true', 'false']).transform((value) => value === 'true');

export const textBn = (max: number) => z.string().trim().min(1).max(max);
export const textEn = (max: number) => z.string().trim().max(max).nullable().optional();
export const optionalText = (max: number) => z.string().trim().max(max).nullable().optional();

export const slugSchema = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'lowercase letters, digits and single dashes')
  .max(80);

export const idParamSchema = z.uuid();
export const slugParamSchema = slugSchema;

/** Public lists use the shop's "show N" sizes; 50 is for admin tables only. */
export const publicPageSchema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce
    .number()
    .pipe(z.literal([9, 12, 18, 24]))
    .default(12),
});

export const urlSchema = z.url({ protocol: /^https$/ }).max(500);
