import { z } from 'zod';

import { moneySchema, optionalText, positiveMoneySchema } from '../../common/dto/fields.js';
import { paginationQuerySchema } from '../../common/dto/pagination-query.dto.js';
import { localeSchema } from '../../common/i18n/locale.js';
import { bdPhoneSchema } from '../../common/phone/bd-phone.js';
import {
  OrderSource,
  OrderStatus,
  PaymentIntent,
  PaymentMethod,
  PaymentStatus,
} from '../../generated/prisma/client.js';

const dateSchema = z.iso.date().meta({ example: '2026-10-28' });
const instantSchema = z.iso
  .datetime({ offset: true })
  .meta({ description: 'ISO 8601 with offset', example: '2026-10-28T13:00:00+06:00' });

// ─── Input ───────────────────────────────────────────────────────────────────────────────────────

const cartLineSchema = z
  .object({
    productId: z.uuid().optional(),
    variantId: z.uuid().optional().meta({ description: 'Required for dalas: the persons variant' }),
    setMenuId: z.uuid().optional(),
    quantity: z.int().min(1).max(500).meta({
      description: 'Pieces; for a set menu the number of persons (at least its minQty)',
      example: 1,
    }),
  })
  .strict()
  .refine((line) => Boolean(line.productId) !== Boolean(line.setMenuId), {
    message: 'give either productId or setMenuId',
  })
  .refine((line) => !(line.setMenuId && line.variantId), {
    message: 'variantId belongs to a product line',
  });
export type CartLine = z.infer<typeof cartLineSchema>;

const linesSchema = z.array(cartLineSchema).min(1).max(30);

export const quoteSchema = z
  .object({
    items: linesSchema,
    scheduledAt: instantSchema
      .optional()
      .meta({ description: 'Checked against the lead time when given' }),
  })
  .strict();
export type QuoteBody = z.infer<typeof quoteSchema>;

const contactSchema = z
  .object({ name: z.string().trim().min(2).max(80), phone: bdPhoneSchema })
  .strict();
const addressInputSchema = z
  .object({
    line: z.string().trim().min(5).max(300).meta({ example: 'বাড়ি ১২, রোড ৩, নাসিরাবাদ' }),
    landmark: optionalText(200),
  })
  .strict();
const trxIdSchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9]{6,30}$/, '6–30 letters and digits')
  .meta({ example: '9KD7XQ2LMN' });

const orderFields = {
  items: linesSchema,
  contact: contactSchema,
  zoneId: z.uuid(),
  address: addressInputSchema,
  scheduledAt: instantSchema,
  notes: optionalText(1000),
};

export const checkoutSchema = z
  .object({
    ...orderFields,
    paymentIntent: z.enum(PaymentIntent),
    trxId: trxIdSchema.optional(),
    expectedSubtotal: moneySchema.meta({
      description:
        'The subtotal the customer saw; a different server subtotal answers 409 PRICE_CHANGED',
    }),
    locale: localeSchema,
  })
  .strict()
  .refine((body) => !body.trxId || body.paymentIntent !== PaymentIntent.COD, {
    message: 'trxId only goes with bKash or Nagad',
    path: ['trxId'],
  });
export type CheckoutBody = z.infer<typeof checkoutSchema>;

export const adminOrderCreateSchema = z
  .object({
    ...orderFields,
    source: z.enum([OrderSource.PHONE, OrderSource.WHATSAPP, OrderSource.ADMIN]),
    paymentIntent: z.enum(PaymentIntent).optional(),
    deliveryCharge: moneySchema.optional(),
  })
  .strict();
export type AdminOrderCreate = z.infer<typeof adminOrderCreateSchema>;

export const itemsUpdateSchema = z.object({ items: linesSchema }).strict();

export const chargesSchema = z
  .object({
    deliveryCharge: moneySchema.optional(),
    discount: moneySchema.optional(),
  })
  .strict()
  .refine((body) => body.deliveryCharge !== undefined || body.discount !== undefined, {
    message: 'send deliveryCharge, discount or both',
  });
export type ChargesBody = z.infer<typeof chargesSchema>;

export const riderAssignSchema = z.object({ riderId: z.uuid() }).strict();

export const statusChangeSchema = z
  .object({
    to: z.enum([
      OrderStatus.CONFIRMED,
      OrderStatus.PREPARING,
      OrderStatus.OUT_FOR_DELIVERY,
      OrderStatus.DELIVERED,
    ]),
    note: optionalText(500),
  })
  .strict();
export type StatusChangeBody = z.infer<typeof statusChangeSchema>;

export const cancelSchema = z.object({ reason: z.string().trim().min(3).max(500) }).strict();

export const paymentCreateSchema = z
  .object({
    method: z.enum(PaymentMethod),
    amount: positiveMoneySchema,
    isAdvance: z.boolean().optional(),
    trxId: trxIdSchema.optional(),
    receivedAt: instantSchema.optional().meta({ description: 'Defaults to now' }),
    note: optionalText(300),
  })
  .strict()
  .refine((body) => !body.trxId || body.method !== PaymentMethod.CASH, {
    message: 'cash has no transaction id',
    path: ['trxId'],
  });
export type PaymentCreate = z.infer<typeof paymentCreateSchema>;

export const refundSchema = z
  .object({
    amount: positiveMoneySchema,
    note: optionalText(300),
  })
  .strict();
export type RefundBody = z.infer<typeof refundSchema>;

export const cashCollectSchema = z
  .object({
    amount: positiveMoneySchema,
    note: optionalText(300),
  })
  .strict();

export const adminOrderListQuerySchema = paginationQuerySchema.extend({
  status: z.enum(OrderStatus).optional(),
  dateField: z.enum(['scheduledAt', 'createdAt', 'deliveredAt']).default('scheduledAt'),
  from: dateSchema.optional().meta({ description: 'First Dhaka day, inclusive' }),
  to: dateSchema.optional().meta({ description: 'Last Dhaka day, inclusive' }),
  zoneId: z.uuid().optional(),
  riderId: z.uuid().optional(),
  paymentStatus: z.enum(PaymentStatus).optional(),
  source: z.enum(OrderSource).optional(),
  q: z
    .string()
    .trim()
    .min(2)
    .max(60)
    .optional()
    .meta({ description: 'Order number, phone or name' }),
});
export type AdminOrderListQuery = z.infer<typeof adminOrderListQuerySchema>;
export const adminOrderExportQuerySchema = adminOrderListQuerySchema.omit({
  page: true,
  pageSize: true,
});
export type AdminOrderExportQuery = z.infer<typeof adminOrderExportQuerySchema>;

export const dayQuerySchema = z.object({
  date: dateSchema.optional().meta({ description: 'Dhaka day; today when left out' }),
});

export const trackQuerySchema = z.object({
  orderNo: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^MCS-\d{6,}$/, 'an order number such as MCS-000123'),
  phone: bdPhoneSchema,
  locale: localeSchema,
});
export type TrackQuery = z.infer<typeof trackQuerySchema>;

export const orderNoParamSchema = z
  .string()
  .regex(/^MCS-\d{6,}$/)
  .meta({ example: 'MCS-000123' });

// ─── Output ──────────────────────────────────────────────────────────────────────────────────────

const orderLineSchema = z.object({
  id: z.uuid(),
  productId: z.uuid().nullable(),
  variantId: z.uuid().nullable(),
  setMenuId: z.uuid().nullable(),
  nameBn: z.string().meta({ example: 'খান্দানি ডালা' }),
  nameEn: z.string().nullable(),
  name: z.string(),
  variantLabelBn: z.string().nullable().meta({ example: '৬ জনের' }),
  variantLabelEn: z.string().nullable(),
  variantLabel: z.string().nullable(),
  persons: z.int().nullable(),
  quantity: z.int(),
  unitPrice: z.string().meta({ example: '3000.00' }),
  lineTotal: z.string().meta({ example: '3000.00' }),
});
export type OrderLineDto = z.infer<typeof orderLineSchema>;

const moneySummaryShape = {
  subtotal: z.string().meta({ example: '4000.00' }),
  discount: z.string().meta({ example: '0.00' }),
  deliveryCharge: z.string().nullable().meta({ example: '150.00' }),
  deliveryChargePending: z.boolean(),
  total: z
    .string()
    .meta({ example: '4150.00', description: 'Provisional while the delivery charge is pending' }),
  paid: z.string().meta({ example: '500.00' }),
  due: z.string().meta({ example: '3650.00' }),
  paymentStatus: z.enum(PaymentStatus),
};

export const quoteResponseSchema = z.object({
  items: z.array(orderLineSchema.omit({ id: true })),
  subtotal: z.string(),
  deliveryChargePending: z.literal(true),
  earliestScheduledAt: z.iso.datetime(),
  sameDayAllowed: z.boolean(),
});
export type QuoteResponse = z.infer<typeof quoteResponseSchema>;

export const checkoutResponseSchema = z.object({
  orderNo: z.string().meta({ example: 'MCS-000123' }),
  status: z.enum(OrderStatus),
  subtotal: z.string(),
  total: z.string(),
  deliveryChargePending: z.literal(true),
  trackingPath: z.string().meta({ example: '/track?orderNo=MCS-000123' }),
});
export type CheckoutResponse = z.infer<typeof checkoutResponseSchema>;

const timelineSchema = z.object({
  status: z.enum(OrderStatus),
  at: z.iso.datetime(),
});

export const trackingSchema = z.object({
  orderNo: z.string(),
  status: z.enum(OrderStatus),
  createdAt: z.iso.datetime(),
  scheduledAt: z.iso.datetime().nullable(),
  zoneName: z.string().nullable(),
  timeline: z.array(timelineSchema),
  items: z.array(
    orderLineSchema.omit({ id: true, productId: true, variantId: true, setMenuId: true }),
  ),
  ...moneySummaryShape,
});
export type TrackingDto = z.infer<typeof trackingSchema>;

export const customerOrderSummarySchema = z.object({
  orderNo: z.string(),
  status: z.enum(OrderStatus),
  createdAt: z.iso.datetime(),
  scheduledAt: z.iso.datetime().nullable(),
  itemCount: z.int(),
  total: z.string(),
  deliveryChargePending: z.boolean(),
  paymentStatus: z.enum(PaymentStatus),
});
export type CustomerOrderSummary = z.infer<typeof customerOrderSummarySchema>;

export const paymentSchema = z.object({
  id: z.uuid(),
  method: z.enum(PaymentMethod),
  amount: z.string().meta({ example: '500.00' }),
  isAdvance: z.boolean(),
  trxId: z.string().nullable(),
  receivedAt: z.iso.datetime(),
  receivedBy: z.object({ id: z.uuid(), name: z.string() }).nullable(),
  note: z.string().nullable(),
  refundOfId: z.uuid().nullable(),
  refundable: z.string().meta({ description: 'Left to refund of this payment; 0 for refunds' }),
  createdAt: z.iso.datetime(),
});
export type PaymentDto = z.infer<typeof paymentSchema>;

export const adminOrderListItemSchema = z.object({
  id: z.uuid(),
  orderNo: z.string(),
  status: z.enum(OrderStatus),
  source: z.enum(OrderSource),
  createdAt: z.iso.datetime(),
  scheduledAt: z.iso.datetime().nullable(),
  contactName: z.string(),
  contactPhone: z.string(),
  zoneName: z.string().nullable(),
  riderName: z.string().nullable(),
  itemCount: z.int(),
  ...moneySummaryShape,
});
export type AdminOrderListItem = z.infer<typeof adminOrderListItemSchema>;

export const adminOrderSchema = adminOrderListItemSchema.extend({
  customer: z.object({ id: z.uuid(), phone: z.string(), name: z.string().nullable() }),
  address: z.object({
    zoneNameBn: z.string().nullable(),
    zoneNameEn: z.string().nullable(),
    line: z.string(),
    landmark: z.string().nullable(),
  }),
  zoneId: z.uuid().nullable(),
  suggestedCharge: z
    .string()
    .nullable()
    .meta({ description: "The zone's hint for the delivery charge" }),
  notes: z.string().nullable(),
  paymentIntent: z.enum(PaymentIntent).nullable(),
  paymentTrxId: z.string().nullable(),
  rider: z.object({ id: z.uuid(), name: z.string(), phone: z.string().nullable() }).nullable(),
  cancelReason: z.string().nullable(),
  confirmedAt: z.iso.datetime().nullable(),
  deliveredAt: z.iso.datetime().nullable(),
  cancelledAt: z.iso.datetime().nullable(),
  createdBy: z.object({ id: z.uuid(), name: z.string() }).nullable(),
  eventBookingId: z.uuid().nullable(),
  items: z.array(orderLineSchema),
  payments: z.array(paymentSchema),
  history: z.array(
    z.object({
      fromStatus: z.enum(OrderStatus).nullable(),
      toStatus: z.enum(OrderStatus),
      note: z.string().nullable(),
      changedBy: z.object({ id: z.uuid(), name: z.string() }).nullable(),
      at: z.iso.datetime(),
    }),
  ),
  whatsappLink: z
    .string()
    .meta({ description: 'Click-to-chat link with the order summary for the customer' }),
});
export type AdminOrderDto = z.infer<typeof adminOrderSchema>;

export const statusCountsSchema = z.record(z.enum(OrderStatus), z.int());
export type StatusCounts = z.infer<typeof statusCountsSchema>;

export const kitchenOrderSchema = z.object({
  id: z.uuid(),
  orderNo: z.string(),
  status: z.enum(OrderStatus),
  scheduledAt: z.iso.datetime().nullable(),
  zoneName: z.string().nullable(),
  notes: z.string().nullable(),
  items: z.array(
    orderLineSchema.pick({ nameBn: true, variantLabelBn: true, persons: true, quantity: true }),
  ),
});
export type KitchenOrderDto = z.infer<typeof kitchenOrderSchema>;

export const riderDeliverySchema = z.object({
  id: z.uuid(),
  orderNo: z.string(),
  status: z.enum(OrderStatus),
  scheduledAt: z.iso.datetime().nullable(),
  contactName: z.string(),
  contactPhone: z.string(),
  address: z.object({
    zoneName: z.string().nullable(),
    line: z.string(),
    landmark: z.string().nullable(),
  }),
  items: z.array(orderLineSchema.pick({ nameBn: true, variantLabelBn: true, quantity: true })),
  total: z.string(),
  paid: z.string(),
  due: z.string(),
});
export type RiderDeliveryDto = z.infer<typeof riderDeliverySchema>;
