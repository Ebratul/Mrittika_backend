import { z } from 'zod';

import { trackQuerySchema } from '../orders/order.schemas.js';

export const paymentMethodsSchema = z.object({
  bkash: z.object({
    online: z.boolean().meta({ description: 'Customers can pay on the bKash page' }),
    demo: z.boolean().meta({ description: "bKash's sandbox: no real money moves" }),
  }),
});

export const bkashStartSchema = trackQuerySchema.pick({ orderNo: true, phone: true }).strict();

export const bkashStartedSchema = z.object({
  redirectUrl: z.url().nullable().meta({
    description: "bKash's payment page, or null when an earlier payment already settled the order",
  }),
});

export const bkashCallbackSchema = z.object({
  paymentID: z.string().min(1).max(100),
  status: z.string().max(20),
});

/** bKash answers 200 with an error statusCode, so every field but that one may be missing. */
export const bkashReplySchema = z.object({
  statusCode: z.string().optional(),
  statusMessage: z.string().optional(),
  id_token: z.string().optional(),
  expires_in: z.coerce.number().optional(),
  paymentID: z.string().optional(),
  bkashURL: z.url({ protocol: /^https?$/ }).optional(),
  transactionStatus: z.string().optional(),
  trxID: z.string().optional(),
  amount: z.string().optional(),
  currency: z.string().optional(),
});
