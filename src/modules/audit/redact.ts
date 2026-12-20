import { maskPhone } from '../../common/phone/bd-phone.js';

// Matched against object keys anywhere in the value. tokenVersion goes too: harmless, but not worth an exception.
const SECRET_KEY =
  /password|hash|token|secret|api_?key|sealed|otp|pepper|cookie|authorization|^code$/i;
const PHONE_KEY = /phone$/i;

function scrub(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(scrub);
  if (typeof value !== 'object' || value === null) return value;
  const entries = Object.entries(value).flatMap(([key, nested]): [string, unknown][] => {
    if (SECRET_KEY.test(key)) return [];
    if (PHONE_KEY.test(key) && typeof nested === 'string') return [[key, maskPhone(nested)]];
    return [[key, scrub(nested)]];
  });
  return Object.fromEntries(entries);
}

/**
 * JSON-safe copy of a value for AuditLog.before/after with secrets removed and phone numbers masked.
 * Dates become ISO strings and Decimals strings, as they would in an API response.
 */
export function redactForAudit(value: unknown): unknown {
  if (value === undefined) return undefined;
  return scrub(JSON.parse(JSON.stringify(value)) as unknown);
}
