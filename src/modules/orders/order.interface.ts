import type { z } from 'zod';

import type { Locale } from '../../common/i18n/locale.js';
import type {
  OrderSource,
  PaymentIntent,
  PaymentMethod,
  Prisma,
  UserRole,
} from '../../generated/prisma/client.js';
import type {
  adminOrderCreateSchema,
  adminOrderExportQuerySchema,
  adminOrderListItemSchema,
  adminOrderListQuerySchema,
  adminOrderSchema,
  chargesSchema,
  checkoutResponseSchema,
  checkoutSchema,
  customerOrderSummarySchema,
  kitchenOrderSchema,
  paymentCreateSchema,
  paymentSchema,
  quoteResponseSchema,
  quoteSchema,
  refundSchema,
  riderDeliverySchema,
  statusChangeSchema,
  statusCountsSchema,
  trackingSchema,
  trackQuerySchema,
} from './order.schemas.js';
import type { PricedCart } from './pricing.service.js';

/**
 * Idempotency-Key handling for checkout (D1): the first request with a key runs, a repeat with the same body
 * gets the stored result for 24 hours, a repeat with another body is refused.
 */
export interface IdempotentResult<T> {
  result: T;
  /** True when the stored result of an earlier request is returned (answered 200, not 201). */
  replayed: boolean;
}

export interface LeadTimeRules {
  minLeadHours: number;
  sameDayAllowed: boolean;
}

export interface LifecycleActor {
  userId: string;
  role: UserRole;
  riderId: string | null;
}

export interface ChargeChanges {
  deliveryCharge?: Prisma.Decimal;
  discount?: Prisma.Decimal;
}

export interface TransitionActor {
  role: UserRole;
  /** The Rider row linked to a RIDER account; null for everyone else. */
  riderId: string | null;
}

export interface NewOrder {
  customerId: string;
  contactName: string;
  contactPhone: string;
  zoneId: string;
  addressLine: string;
  landmark: string | null;
  scheduledAt: Date;
  notes: string | null;
  source: OrderSource;
  locale: Locale;
  cart: PricedCart;
  paymentIntent: PaymentIntent | null;
  paymentTrxId: string | null;
  deliveryCharge: Prisma.Decimal | null;
  createdById: string | null;
  eventBookingId: string | null;
}

/** As stored in Order.addressSnapshot at checkout. */
export interface AddressSnapshot {
  zoneNameBn: string | null;
  zoneNameEn: string | null;
  addressLine: string;
  landmark: string | null;
}

export type QuoteBody = z.infer<typeof quoteSchema>;

export type CheckoutBody = z.infer<typeof checkoutSchema>;

export type AdminOrderCreate = z.infer<typeof adminOrderCreateSchema>;

export type ChargesBody = z.infer<typeof chargesSchema>;

export type StatusChangeBody = z.infer<typeof statusChangeSchema>;

export type PaymentCreate = z.infer<typeof paymentCreateSchema>;

export type RefundBody = z.infer<typeof refundSchema>;

export type AdminOrderListQuery = z.infer<typeof adminOrderListQuerySchema>;

export type AdminOrderExportQuery = z.infer<typeof adminOrderExportQuerySchema>;

export type TrackQuery = z.infer<typeof trackQuerySchema>;

export type QuoteResponse = z.infer<typeof quoteResponseSchema>;

export type CheckoutResponse = z.infer<typeof checkoutResponseSchema>;

export type TrackingDto = z.infer<typeof trackingSchema>;

export type CustomerOrderSummary = z.infer<typeof customerOrderSummarySchema>;

export type PaymentDto = z.infer<typeof paymentSchema>;

export type AdminOrderListItem = z.infer<typeof adminOrderListItemSchema>;

export type AdminOrderDto = z.infer<typeof adminOrderSchema>;

export type StatusCounts = z.infer<typeof statusCountsSchema>;

export type KitchenOrderDto = z.infer<typeof kitchenOrderSchema>;

export type RiderDeliveryDto = z.infer<typeof riderDeliverySchema>;

export interface NewPayment {
  method: PaymentMethod;
  amount: string;
  isAdvance: boolean;
  trxId: string | null;
  receivedAt: Date;
  note: string | null;
  /** null: taken by the online gateway, not by a staff member. */
  receivedById: string | null;
}
