import { Prisma } from '../../generated/prisma/client.js';
import { toBanglaDigits } from './digits.js';
import type { Locale } from './locale.js';

/** 1,20,000 grouping (thousands, then lakhs and crores), as amounts are written in Bangladesh. */
function groupSouthAsian(integer: string): string {
  if (integer.length <= 3) return integer;
  const head = integer.slice(0, -3);
  return `${head.replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${integer.slice(-3)}`;
}

/** "৳৪,১৫০" / "৳4,150"; paisa only when there are any ("৳4,150.50"). */
export function formatTaka(amount: Prisma.Decimal | string, locale: Locale): string {
  const fixed = new Prisma.Decimal(amount).toFixed(2);
  const negative = fixed.startsWith('-');
  const [integer = '0', paisa = '00'] = fixed.replace('-', '').split('.');
  const text = `${groupSouthAsian(integer)}${paisa === '00' ? '' : `.${paisa}`}`;
  const localized = locale === 'bn' ? toBanglaDigits(text) : text;
  return `${negative ? '−' : ''}৳${localized}`;
}
