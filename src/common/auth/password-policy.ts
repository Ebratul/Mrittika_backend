import { COMMON_PASSWORDS } from './common-passwords.js';

export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 128;

export interface PasswordContext {
  email: string;
  name?: string;
}

/**
 * Reasons a staff password is rejected, empty when it is acceptable. Length and blocklist only, no
 * composition rules (NIST SP 800-63B).
 */
export function passwordProblems(password: string, context: PasswordContext): string[] {
  const problems: string[] = [];
  if (Array.from(password).length < PASSWORD_MIN_LENGTH) {
    problems.push(`must be at least ${String(PASSWORD_MIN_LENGTH)} characters`);
  }
  if (Array.from(password).length > PASSWORD_MAX_LENGTH) {
    problems.push(`must be at most ${String(PASSWORD_MAX_LENGTH)} characters`);
  }
  const lower = password.toLowerCase();
  if (COMMON_PASSWORDS.has(lower) || /^(.)\1+$/.test(password)) {
    problems.push('is too common');
  }
  const localPart = context.email.toLowerCase().split('@')[0] ?? '';
  if (localPart.length >= 3 && lower.includes(localPart)) {
    problems.push('must not contain your email address');
  }
  const nameParts = (context.name ?? '')
    .toLowerCase()
    .split(/\s+/)
    .filter((part) => part.length >= 3);
  if (nameParts.some((part) => lower.includes(part))) {
    problems.push('must not contain your name');
  }
  return problems;
}
