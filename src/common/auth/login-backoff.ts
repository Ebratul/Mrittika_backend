/** Attempts per account and client network allowed before any delay. */
export const FREE_FAILURES = 5;
/** Attempts per account and client network that trigger a temporary lock for that network. */
export const LOCK_AFTER_FAILURES = 20;
/** Delay after the n-th attempt: 2^(n−5) seconds from the 6th, capped here. */
export const MAX_DELAY_MS = 15 * 60_000;
export const LOCK_MS = 15 * 60_000;
/** Looser cap per account across all networks, against distributed guessing. */
export const ACCOUNT_ATTEMPTS_PER_HOUR = 50;

/** The /24 (IPv4) or /64 (IPv6) a client address belongs to: one household or office shares the counter. */
export function clientNetwork(ip: string | null): string {
  if (!ip) return 'unknown';
  const v4 = /^(?:::ffff:)?(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.\d{1,3}$/i.exec(ip);
  if (v4) return `${v4[1] ?? ''}.${v4[2] ?? ''}.${v4[3] ?? ''}.0/24`;
  const groups = ip.toLowerCase().split('::')[0]?.split(':') ?? [];
  return `${groups.slice(0, 4).join(':')}::/64`;
}

/**
 * Key for per-client rate limits: the address for IPv4, where carrier NAT puts many households behind one
 * address and /24 would be too coarse; the /64 for IPv6, which one subscriber can rotate through freely.
 */
export function throttleTracker(ip: string | null): string {
  if (!ip) return 'unknown';
  return /^(?:::ffff:)?\d{1,3}(\.\d{1,3}){3}$/i.test(ip)
    ? ip.replace(/^::ffff:/i, '')
    : clientNetwork(ip);
}
