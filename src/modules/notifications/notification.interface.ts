import type { Locale } from '../../common/i18n/locale.js';
import type { TemplateKey } from './templates.js';

/** Sends one plain-text email. A real SMTP or API provider implements this once one is chosen (D5). */
export interface EmailProvider {
  send(to: string, subject: string, text: string): Promise<void>;
}

export interface NotificationJob {
  notificationId: string;
}

/** What a Notification row's payload holds: the language, the variables and an email subject. */
export interface NotificationPayload<K extends TemplateKey = TemplateKey> {
  locale: Locale;
  vars: TemplateVars[K];
  subject: string;
}

/** Variables per message. Amounts are decimal strings; dates are ISO instants. No codes or secrets. */
export interface TemplateVars {
  'order.received': { orderNo: string; subtotal: string; trackUrl: string | null };
  'order.confirmed': {
    orderNo: string;
    deliveryCharge: string;
    total: string;
    trackUrl: string | null;
  };
  'order.out_for_delivery': {
    orderNo: string;
    riderName: string | null;
    riderPhone: string | null;
    due: string;
  };
  'order.delivered': { orderNo: string };
  'booking.received': { bookingRef: string; eventDate: string };
  'booking.quoted': { bookingRef: string; eventDate: string; quotedAmount: string };
  'booking.confirmed': { bookingRef: string; advanceAmount: string; orderNo: string };
}
