// Bangladesh has no daylight saving time: Asia/Dhaka is always UTC+6.
const OFFSET_MS = 6 * 60 * 60_000;
const DAY_MS = 24 * 60 * 60_000;

/** The business day (YYYY-MM-DD in Asia/Dhaka) an instant falls on. */
export function dhakaDate(instant: Date): string {
  return new Date(instant.getTime() + OFFSET_MS).toISOString().slice(0, 10);
}

/** [start, end) of a Dhaka business day, as instants. */
export function dhakaDayRange(day: string): { start: Date; end: Date } {
  const start = new Date(Date.parse(`${day}T00:00:00.000Z`) - OFFSET_MS);
  return { start, end: new Date(start.getTime() + DAY_MS) };
}

/** [start, end) of a calendar month (YYYY-MM) in Dhaka. */
export function dhakaMonthRange(month: string): { start: Date; end: Date } {
  const [year, monthIndex] = month.split('-').map(Number) as [number, number];
  const start = new Date(Date.UTC(year, monthIndex - 1, 1) - OFFSET_MS);
  const end = new Date(Date.UTC(year, monthIndex, 1) - OFFSET_MS);
  return { start, end };
}
