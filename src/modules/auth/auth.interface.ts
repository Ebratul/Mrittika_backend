import type { z } from 'zod';

import type {
  accessTokenSchema,
  changePasswordSchema,
  customerLoginResponseSchema,
  meSchema,
  otpRequestedSchema,
  otpRequestSchema,
  otpVerifySchema,
  staffLoginResponseSchema,
  staffLoginSchema,
  subjectSchema,
} from './auth.schemas.js';

export interface IssuedAccessToken {
  accessToken: string;
  /** Seconds. */
  expiresIn: number;
}

export type StaffLoginBody = z.infer<typeof staffLoginSchema>;

export type SubjectBody = z.infer<typeof subjectSchema>;

export type ChangePasswordBody = z.infer<typeof changePasswordSchema>;

export type OtpRequestBody = z.infer<typeof otpRequestSchema>;

export type OtpVerifyBody = z.infer<typeof otpVerifySchema>;

export type AccessTokenResponse = z.infer<typeof accessTokenSchema>;

export type StaffLoginResponse = z.infer<typeof staffLoginResponseSchema>;

export type CustomerLoginResponse = z.infer<typeof customerLoginResponseSchema>;

export type OtpRequested = z.infer<typeof otpRequestedSchema>;

export type MeResponse = z.infer<typeof meSchema>;

export interface CustomerSession extends Session {
  customer: { id: string; phone: string; name: string | null };
}

export interface LoginReservation {
  email: string;
  network: string;
  /** Set when this attempt started a lock for the network. */
  lockedUntil: Date | null;
}

export interface ClientMeta {
  ip: string | null;
  userAgent: string | null;
}

export interface IssuedRefreshToken {
  token: string;
  expiresAt: Date;
}

export interface Session extends IssuedAccessToken {
  refresh: IssuedRefreshToken;
}

/** Sends one text message. Implementations must not log the message body in production. */
export interface SmsProvider {
  send(to: string, text: string): Promise<void>;
}
