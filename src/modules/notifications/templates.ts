import { toBanglaDigits } from '../../common/i18n/digits.js';
import type { Locale } from '../../common/i18n/locale.js';
import { formatTaka } from '../../common/i18n/money.js';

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
export type TemplateKey = keyof TemplateVars;

function day(iso: string, locale: Locale): string {
  return new Intl.DateTimeFormat(locale === 'bn' ? 'bn-BD' : 'en-GB', {
    timeZone: 'Asia/Dhaka',
    dateStyle: 'long',
  }).format(new Date(iso));
}

const track = (url: string | null, locale: Locale) =>
  url ? (locale === 'bn' ? ` ট্র্যাক করুন: ${url}` : ` Track: ${url}`) : '';

const rider = (name: string | null, phone: string | null, locale: Locale) => {
  if (!name) return '';
  const contact = phone ? ` (${locale === 'bn' ? toBanglaDigits(phone) : phone})` : '';
  return locale === 'bn' ? ` রাইডার ${name}${contact}।` : ` Rider ${name}${contact}.`;
};

const TEXT: { [K in TemplateKey]: Record<Locale, (vars: TemplateVars[K]) => string> } = {
  'order.received': {
    bn: (v) =>
      `মৃত্তিকা: অর্ডার ${v.orderNo} পেয়েছি। খাবার ${formatTaka(v.subtotal, 'bn')}; ডেলিভারি চার্জসহ চূড়ান্ত মোট শিগগির জানাব।${track(v.trackUrl, 'bn')}`,
    en: (v) =>
      `Mrittika: we received order ${v.orderNo}. Food ${formatTaka(v.subtotal, 'en')}; we will send the final total with the delivery charge shortly.${track(v.trackUrl, 'en')}`,
  },
  'order.confirmed': {
    bn: (v) =>
      `মৃত্তিকা: অর্ডার ${v.orderNo} কনফার্ম হয়েছে। ডেলিভারি চার্জ ${formatTaka(v.deliveryCharge, 'bn')}, সর্বমোট ${formatTaka(v.total, 'bn')}।${track(v.trackUrl, 'bn')}`,
    en: (v) =>
      `Mrittika: order ${v.orderNo} is confirmed. Delivery charge ${formatTaka(v.deliveryCharge, 'en')}, total ${formatTaka(v.total, 'en')}.${track(v.trackUrl, 'en')}`,
  },
  'order.out_for_delivery': {
    bn: (v) =>
      `মৃত্তিকা: অর্ডার ${v.orderNo} রওনা হয়েছে।${rider(v.riderName, v.riderPhone, 'bn')} বাকি ${formatTaka(v.due, 'bn')}।`,
    en: (v) =>
      `Mrittika: order ${v.orderNo} is on its way.${rider(v.riderName, v.riderPhone, 'en')} Due ${formatTaka(v.due, 'en')}.`,
  },
  'order.delivered': {
    bn: (v) => `মৃত্তিকা: অর্ডার ${v.orderNo} ডেলিভারি হয়েছে। ধন্যবাদ!`,
    en: (v) => `Mrittika: order ${v.orderNo} has been delivered. Thank you!`,
  },
  'booking.received': {
    bn: (v) =>
      `মৃত্তিকা: ${day(v.eventDate, 'bn')}-এর অনুষ্ঠানের অনুরোধ (${v.bookingRef}) পেয়েছি। শিগগির দাম জানাব।`,
    en: (v) =>
      `Mrittika: we received your event request for ${day(v.eventDate, 'en')} (${v.bookingRef}). We will send a quote shortly.`,
  },
  'booking.quoted': {
    bn: (v) =>
      `মৃত্তিকা: ${day(v.eventDate, 'bn')}-এর অনুষ্ঠানের (${v.bookingRef}) দাম ${formatTaka(v.quotedAmount, 'bn')}। কনফার্ম করতে আমাদের ফোন করুন।`,
    en: (v) =>
      `Mrittika: the quote for your event on ${day(v.eventDate, 'en')} (${v.bookingRef}) is ${formatTaka(v.quotedAmount, 'en')}. Call us to confirm.`,
  },
  'booking.confirmed': {
    bn: (v) =>
      `মৃত্তিকা: অনুষ্ঠান ${v.bookingRef} কনফার্ম হয়েছে। অগ্রিম ${formatTaka(v.advanceAmount, 'bn')} পেয়েছি; অর্ডার নম্বর ${v.orderNo}।`,
    en: (v) =>
      `Mrittika: event ${v.bookingRef} is confirmed. Advance ${formatTaka(v.advanceAmount, 'en')} received; order number ${v.orderNo}.`,
  },
};

export const TEMPLATE_KEYS = Object.keys(TEXT) as TemplateKey[];

export function render<K extends TemplateKey>(
  key: K,
  locale: Locale,
  vars: TemplateVars[K],
): string {
  return TEXT[key][locale](vars);
}

export function isTemplateKey(value: string): value is TemplateKey {
  return value in TEXT;
}

/**
 * Renders a stored payload. Its variables were written by NotificationsService for this very template, where
 * TemplateVars checked them; a row damaged since makes rendering throw, and the sender records the failure.
 */
export function renderStored(key: TemplateKey, locale: Locale, vars: unknown): string {
  return (TEXT[key][locale] as (input: unknown) => string)(vars);
}
