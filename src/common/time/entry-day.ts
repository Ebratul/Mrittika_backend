import { HttpStatus } from '@nestjs/common';

import { AppError } from '../errors/app-error.js';
import { ErrorCode } from '../errors/error-code.js';
import { daysBetween } from './dhaka.js';

/**
 * How far back staff may date or correct money and stock entries. Long enough to catch up after a holiday or
 * fix last week's slip; older books stay closed, so reports already handed over do not change.
 */
export const CORRECTION_DAYS = 7;

/** A business day staff may enter or change: not in the future and at most CORRECTION_DAYS back. */
export function assertEntryDay(day: string, today: string, path = 'date'): void {
  const back = daysBetween(day, today);
  if (back < 0) {
    throw new AppError(
      ErrorCode.UNPROCESSABLE,
      'Entries cannot be dated in the future',
      HttpStatus.UNPROCESSABLE_ENTITY,
      [{ path, message: 'today or earlier' }],
    );
  }
  if (back > CORRECTION_DAYS) {
    throw new AppError(
      ErrorCode.UNPROCESSABLE,
      `Entries older than ${String(CORRECTION_DAYS)} days are closed; correct them with today's entries`,
      HttpStatus.UNPROCESSABLE_ENTITY,
      [{ path, message: `at most ${String(CORRECTION_DAYS)} days back` }],
    );
  }
}
