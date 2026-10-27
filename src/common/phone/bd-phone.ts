import { z } from 'zod';

const BANGLA_DIGITS = '০১২৩৪৫৬৭৮৯';
const CANONICAL = /^01[3-9]\d{8}$/;

/**
 * Canonical form of a Bangladeshi mobile number (`01XXXXXXXXX`) or null. Accepts Bangla digits, spaces,
 * dashes, dots, brackets and a +880 / 880 country prefix (ADR 0006).
 */
export function normalizeBdPhone(input: string): string | null {
  const ascii = input.replace(/[০-৯]/g, (digit) => String(BANGLA_DIGITS.indexOf(digit)));
  let digits = ascii.trim().replace(/[\s\-.()]/g, '');
  if (digits.startsWith('+880')) digits = `0${digits.slice(4)}`;
  else if (digits.startsWith('880')) digits = `0${digits.slice(3)}`;
  return CANONICAL.test(digits) ? digits : null;
}

/** `017****5678`: enough to recognise a number in logs and the admin without exposing it. */
export function maskPhone(phone: string): string {
  return phone.length >= 7 ? `${phone.slice(0, 3)}****${phone.slice(-4)}` : '****';
}

// overwrite() keeps the type a string, so the schema still converts to OpenAPI.
export const bdPhoneSchema = z
  .string()
  .max(32)
  .overwrite((value) => normalizeBdPhone(value) ?? value)
  .regex(CANONICAL, 'must be a Bangladeshi mobile number such as 01712345678')
  .meta({ example: '01712345678' });
