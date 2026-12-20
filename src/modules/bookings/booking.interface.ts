import type { z } from 'zod';

import type {
  bookingAcceptedSchema,
  bookingListQuerySchema,
  bookingRequestSchema,
  bookingSchema,
  calendarDaySchema,
  confirmSchema,
  quoteSchema,
} from './booking.schemas.js';

export type BookingRequest = z.infer<typeof bookingRequestSchema>;

export type BookingAccepted = z.infer<typeof bookingAcceptedSchema>;

export type BookingListQuery = z.infer<typeof bookingListQuerySchema>;

export type BookingQuoteBody = z.infer<typeof quoteSchema>;

export type BookingConfirmBody = z.infer<typeof confirmSchema>;

export type BookingDto = z.infer<typeof bookingSchema>;

export type CalendarDay = z.infer<typeof calendarDaySchema>;
