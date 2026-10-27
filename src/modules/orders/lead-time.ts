import { HttpStatus } from '@nestjs/common';

import { AppError } from '../../common/errors/app-error.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import { dhakaDate, dhakaDayRange } from '../../common/time/dhaka.js';

const HOUR_MS = 60 * 60_000;
/** Orders further out are almost certainly a typo in the year. */
const MAX_AHEAD_DAYS = 180;

export interface LeadTimeRules {
  minLeadHours: number;
  sameDayAllowed: boolean;
}

/** The first instant assertLeadTime accepts: now + minLeadHours, moved to tomorrow when same-day is off. */
export function earliestAllowed(now: Date, rules: LeadTimeRules): Date {
  const earliest = new Date(now.getTime() + rules.minLeadHours * HOUR_MS);
  if (rules.sameDayAllowed || dhakaDate(earliest) !== dhakaDate(now)) return earliest;
  return dhakaDayRange(dhakaDate(new Date(now.getTime() + 24 * HOUR_MS))).start;
}

/** scheduledAt must leave the kitchen minLeadHours and, unless allowed, not fall on today's Dhaka date. */
export function assertLeadTime(scheduledAt: Date, now: Date, rules: LeadTimeRules): void {
  const earliest = new Date(now.getTime() + rules.minLeadHours * HOUR_MS);
  const fail = (message: string): never => {
    throw new AppError(ErrorCode.LEAD_TIME, message, HttpStatus.UNPROCESSABLE_ENTITY, {
      earliest: earliestAllowed(now, rules).toISOString(),
      minLeadHours: rules.minLeadHours,
      sameDayAllowed: rules.sameDayAllowed,
    });
  };
  if (scheduledAt < earliest)
    fail(`Orders need at least ${String(rules.minLeadHours)} hours' notice`);
  if (!rules.sameDayAllowed && dhakaDate(scheduledAt) === dhakaDate(now))
    fail('Same-day orders are not taken');
  if (scheduledAt.getTime() - now.getTime() > MAX_AHEAD_DAYS * 24 * HOUR_MS)
    fail(`Orders can be placed at most ${String(MAX_AHEAD_DAYS)} days ahead`);
}
