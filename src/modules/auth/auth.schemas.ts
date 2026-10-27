import { z } from 'zod';

import { PASSWORD_MAX_LENGTH } from '../../common/auth/password-policy.js';
import { Audience } from '../../common/auth/principal.js';
import { bdPhoneSchema } from '../../common/phone/bd-phone.js';
import { staffSchema } from '../users/staff.dto.js';

export const staffLoginSchema = z
  .object({
    email: z.email().max(254).meta({ example: 'owner@mrittika.example' }),
    password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
  })
  .strict();
export type StaffLoginBody = z.infer<typeof staffLoginSchema>;

export const subjectSchema = z
  .object({ subject: z.enum([Audience.Staff, Audience.Customer]).meta({ example: 'staff' }) })
  .strict();
export type SubjectBody = z.infer<typeof subjectSchema>;

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1).max(PASSWORD_MAX_LENGTH),
    newPassword: z
      .string()
      .min(1)
      .max(PASSWORD_MAX_LENGTH)
      .meta({ example: 'kalo-megh brishti 42' }),
  })
  .strict();
export type ChangePasswordBody = z.infer<typeof changePasswordSchema>;

const BANGLA_DIGITS = '০১২৩৪৫৬৭৮৯';

export const otpRequestSchema = z.object({ phone: bdPhoneSchema }).strict();
export type OtpRequestBody = z.infer<typeof otpRequestSchema>;

export const otpVerifySchema = z
  .object({
    phone: bdPhoneSchema,
    code: z
      .string()
      .max(12)
      .overwrite((value) =>
        value.trim().replace(/[০-৯]/g, (digit) => String(BANGLA_DIGITS.indexOf(digit))),
      )
      .regex(/^\d{6}$/, 'must be the 6-digit code from the SMS')
      .meta({ example: '482915' }),
  })
  .strict();
export type OtpVerifyBody = z.infer<typeof otpVerifySchema>;

export const accessTokenSchema = z.object({
  accessToken: z.string().meta({ example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9…' }),
  expiresIn: z.int().meta({ description: 'Seconds until the access token expires', example: 900 }),
});
export type AccessTokenResponse = z.infer<typeof accessTokenSchema>;

export const staffLoginResponseSchema = accessTokenSchema.extend({ user: staffSchema });
export type StaffLoginResponse = z.infer<typeof staffLoginResponseSchema>;

export const customerIdentitySchema = z.object({
  id: z.uuid(),
  phone: z.string().meta({ example: '01712345678' }),
  name: z.string().nullable().meta({ example: 'করিম' }),
});

export const customerLoginResponseSchema = accessTokenSchema.extend({
  customer: customerIdentitySchema,
});
export type CustomerLoginResponse = z.infer<typeof customerLoginResponseSchema>;

export const otpRequestedSchema = z.object({
  message: z.string().meta({ example: 'If this number can receive SMS, a code has been sent.' }),
});
export type OtpRequested = z.infer<typeof otpRequestedSchema>;

export const meSchema = z.discriminatedUnion('kind', [
  staffSchema.extend({ kind: z.literal('staff') }),
  customerIdentitySchema.extend({ kind: z.literal('customer') }),
]);
export type MeResponse = z.infer<typeof meSchema>;
