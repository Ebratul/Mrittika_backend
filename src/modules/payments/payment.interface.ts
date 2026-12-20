import type { z } from 'zod';

import type {
  bkashCallbackSchema,
  bkashReplySchema,
  bkashStartedSchema,
  bkashStartSchema,
  paymentMethodsSchema,
} from './payment.schemas.js';

export type PaymentMethods = z.output<typeof paymentMethodsSchema>;
export type BkashStart = z.output<typeof bkashStartSchema>;
export type BkashStarted = z.output<typeof bkashStartedSchema>;
export type BkashCallback = z.output<typeof bkashCallbackSchema>;
export type BkashReply = z.output<typeof bkashReplySchema>;

/** Shown to the customer on the order page as ?payment=. `pending`: bKash did not say yet. */
export type PaymentOutcome = 'success' | 'failed' | 'cancelled' | 'pending';

/** What bKash says about a payment; null when it could not be asked. */
export type BkashState = { completed: true; trxId: string; amount: string } | { completed: false };
