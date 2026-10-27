import { Prisma, ProductKind } from '../../generated/prisma/client.js';

type Decimal = Prisma.Decimal;

export const BULK_PRICE_MODES = ['percent', 'fixed'] as const;
export type BulkPriceMode = (typeof BULK_PRICE_MODES)[number];
export const ROUNDING_STEPS = [1, 5, 10] as const;
export type RoundingStep = (typeof ROUNDING_STEPS)[number];

/** The price a listing shows as "from": basePrice for items and combos, the cheapest live variant for dalas. */
export function priceFromOf(
  kind: ProductKind,
  basePrice: Decimal | string | null | undefined,
  variants: readonly { price: Decimal | string; isActive: boolean }[],
): Decimal | null {
  if (kind !== ProductKind.DALA)
    return basePrice === null || basePrice === undefined ? null : new Prisma.Decimal(basePrice);
  const prices = variants
    .filter((variant) => variant.isActive)
    .map((variant) => new Prisma.Decimal(variant.price));
  return prices.length === 0 ? null : Prisma.Decimal.min(...prices);
}

/**
 * New price after a bulk change: `percent` scales by (100 + value)%, `fixed` adds value (negative lowers).
 * Rounds half up to whole multiples of `roundTo` taka, else to paisa, and never goes below zero.
 */
export function adjustPrice(
  price: Decimal | string,
  mode: BulkPriceMode,
  value: Decimal | string,
  roundTo?: RoundingStep,
): Decimal {
  const current = new Prisma.Decimal(price);
  const delta = new Prisma.Decimal(value);
  const raw =
    mode === 'percent' ? current.times(delta.plus(100)).dividedBy(100) : current.plus(delta);
  const rounded = roundTo
    ? raw.dividedBy(roundTo).toDecimalPlaces(0, Prisma.Decimal.ROUND_HALF_UP).times(roundTo)
    : raw.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
  return Prisma.Decimal.max(rounded, 0);
}

export function money(value: Decimal | null | undefined): string | null {
  return value === null || value === undefined ? null : value.toFixed(2);
}
