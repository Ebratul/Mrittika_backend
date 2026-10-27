import { z } from 'zod';

import { moneySchema, optionalText, positiveMoneySchema } from '../../common/dto/fields.js';
import { paginationQuerySchema } from '../../common/dto/pagination-query.dto.js';
import { localeSchema } from '../../common/i18n/locale.js';
import { bdPhoneSchema } from '../../common/phone/bd-phone.js';
import {
  BookingStatus,
  EventType,
  PaymentMethod,
  ProgramTier,
} from '../../generated/prisma/client.js';

const instantSchema = z.iso
  .datetime({ offset: true })
  .meta({ example: '2026-12-12T19:00:00+06:00' });

export const bookingRequestSchema = z
  .object({
    eventType: z.enum(EventType),
    eventDate: instantSchema,
    guests: z.int().min(1).max(10_000).meta({ example: 150 }),
    venue: z.string().trim().min(5).max(300).meta({ example: 'কমিউনিটি সেন্টার, জিইসি মোড়' }),
    programMenuId: z.uuid().optional(),
    contact: z.object({ name: z.string().trim().min(2).max(80), phone: bdPhoneSchema }).strict(),
    notes: optionalText(1000),
    locale: localeSchema,
  })
  .strict();
export type BookingRequest = z.infer<typeof bookingRequestSchema>;

export const bookingAcceptedSchema = z.object({
  ref: z.string().meta({ example: 'B-1A2B3C' }),
  status: z.enum(BookingStatus),
  estimate: z
    .string()
    .nullable()
    .meta({ description: 'perHeadPrice × guests when a program menu was chosen' }),
});
export type BookingAccepted = z.infer<typeof bookingAcceptedSchema>;

export const bookingListQuerySchema = paginationQuerySchema.extend({
  status: z.enum(BookingStatus).optional(),
  month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
    .optional()
    .meta({ description: 'Events in this Dhaka month (YYYY-MM)', example: '2026-12' }),
});
export type BookingListQuery = z.infer<typeof bookingListQuerySchema>;

export const calendarQuerySchema = z.object({
  month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
    .meta({ example: '2026-12' }),
});

export const quoteSchema = z
  .object({ quotedAmount: positiveMoneySchema, note: optionalText(500) })
  .strict();
export type BookingQuoteBody = z.infer<typeof quoteSchema>;

export const confirmSchema = z
  .object({
    zoneId: z.uuid().meta({ description: 'Delivery zone of the venue, for the order' }),
    advance: z
      .object({
        method: z.enum(PaymentMethod),
        amount: positiveMoneySchema,
        trxId: z
          .string()
          .trim()
          .regex(/^[A-Za-z0-9]{6,30}$/)
          .optional(),
        receivedAt: instantSchema.optional(),
      })
      .strict(),
  })
  .strict();
export type BookingConfirmBody = z.infer<typeof confirmSchema>;

export const bookingCancelSchema = z.object({ reason: z.string().trim().min(3).max(500) }).strict();

export const bookingSchema = z.object({
  id: z.uuid(),
  ref: z.string(),
  status: z.enum(BookingStatus),
  eventType: z.enum(EventType),
  eventDate: z.iso.datetime(),
  guests: z.int(),
  venue: z.string(),
  programMenu: z
    .object({
      id: z.uuid(),
      tier: z.enum(ProgramTier),
      nameBn: z.string(),
      perHeadPrice: z.string(),
    })
    .nullable(),
  estimate: z.string().nullable(),
  contactName: z.string(),
  contactPhone: z.string(),
  locale: z.enum(['bn', 'en']),
  notes: z.string().nullable(),
  quotedAmount: moneySchema.nullable(),
  quoteNote: z.string().nullable(),
  advanceAmount: z.string().nullable(),
  cancelReason: z.string().nullable(),
  order: z.object({ id: z.uuid(), orderNo: z.string() }).nullable(),
  createdAt: z.iso.datetime(),
  quotedAt: z.iso.datetime().nullable(),
  confirmedAt: z.iso.datetime().nullable(),
  completedAt: z.iso.datetime().nullable(),
  cancelledAt: z.iso.datetime().nullable(),
});
export type BookingDto = z.infer<typeof bookingSchema>;

export const calendarDaySchema = z.object({
  date: z.iso.date(),
  bookings: z.array(
    bookingSchema
      .pick({ id: true, ref: true, status: true, eventType: true, guests: true, contactName: true })
      .extend({
        eventDate: z.iso.datetime(),
      }),
  ),
});
export type CalendarDay = z.infer<typeof calendarDaySchema>;
