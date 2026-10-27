import { Prisma } from '../../src/generated/prisma/client.js';

// Every value here is OPEN in docs/business-rules.md §5 and must be replaced with the owner's figure.
// Keep this file and seed-data/README.md ("Values the owner must confirm") in step.

/**
 * Per-person placeholder, from the illustrative example in business-rules.md §1.1 (6 persons → ৳3,000).
 * Dala variants are `persons × PLACEHOLDER_PRICE`; à la carte items, program menus (per head) and set
 * menus (per person) use it as is. The same figure everywhere makes a forgotten placeholder easy to spot.
 */
export const PLACEHOLDER_PRICE = '500.00';

/** Suggested delivery charge for every zone; the cash book shows ৳100–350 (worked example §2.2 uses 150). */
export const PLACEHOLDER_DELIVERY_CHARGE = '150.00';

/** Program menu minimum guests, from the illustrative example in business-rules.md §1.2. */
export const PLACEHOLDER_MIN_GUESTS = 50;

/** Set menu minimum quantity. */
export const PLACEHOLDER_SET_MIN_QTY = 10;

/** Minimum hours between ordering and `scheduledAt`. */
export const PLACEHOLDER_MIN_LEAD_HOURS = 24;

/** Shown where a dala's, program menu's or set menu's real contents are not known yet. */
export const PLACEHOLDER_CONTENTS = {
  nameBn: 'আইটেমের তালিকা শীঘ্রই যোগ হবে',
  nameEn: 'Item list to be confirmed',
} as const;

export const PLACEHOLDER_PAGE_BODY = {
  bodyBn: 'এই পাতার লেখা শীঘ্রই যোগ হবে।',
  bodyEn: 'The text for this page is coming soon.',
} as const;

const BANGLA_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'] as const;

export function toBanglaDigits(value: number): string {
  return String(value).replace(/\d/g, (digit) => BANGLA_DIGITS[Number(digit)] ?? digit);
}

export function placeholderVariantPrice(persons: number): string {
  return new Prisma.Decimal(PLACEHOLDER_PRICE).times(persons).toFixed(2);
}
