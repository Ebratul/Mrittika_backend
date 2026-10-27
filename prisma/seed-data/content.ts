import { PLACEHOLDER_MIN_LEAD_HOURS, PLACEHOLDER_PAGE_BODY } from './placeholders.js';

export interface PageSeed {
  slug: string;
  titleBn: string;
  titleEn: string;
  bodyBn: string;
  bodyEn: string;
}

export const PAGES: readonly PageSeed[] = [
  { slug: 'about', titleBn: 'আমাদের সম্পর্কে', titleEn: 'About us', ...PLACEHOLDER_PAGE_BODY },
  { slug: 'policy', titleBn: 'নীতিমালা', titleEn: 'Policies', ...PLACEHOLDER_PAGE_BODY },
  { slug: 'terms', titleBn: 'শর্তাবলি', titleEn: 'Terms and conditions', ...PLACEHOLDER_PAGE_BODY },
];

/** Contact details stay empty until the owner provides them; the address is the city only. */
export const BUSINESS_PROFILE = {
  nameBn: 'মৃত্তিকা ক্যাটারিং সার্ভিস',
  nameEn: 'Mrittika Catering Service',
  addressBn: 'চট্টগ্রাম',
  addressEn: 'Chattogram',
  phones: [] as string[],
  social: {},
  stats: {},
};

/**
 * Settings the API reads; phones and WhatsApp live on BusinessProfile. Empty strings and nulls mean "not set
 * yet"; numeric values are placeholders listed in seed-data/README.md.
 */
export const SITE_SETTINGS: Readonly<Record<string, string | number | boolean | null>> = {
  'payment.bkashNumber': '',
  'payment.nagadNumber': '',
  'order.minLeadHours': PLACEHOLDER_MIN_LEAD_HOURS,
  'order.sameDayAllowed': false,
  'accounts.dailySalesTarget': null,
};

export const ORDER_NO_COUNTER = 'orderNo';
