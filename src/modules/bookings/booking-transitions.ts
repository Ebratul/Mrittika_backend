import { HttpStatus } from '@nestjs/common';

import { AppError } from '../../common/errors/app-error.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import { BookingStatus } from '../../generated/prisma/client.js';

const B = BookingStatus;

/** business-rules §1.2: REQUESTED → QUOTED → CONFIRMED → COMPLETED; cancel before completion. Re-quoting is allowed. */
const NEXT: Readonly<Record<BookingStatus, readonly BookingStatus[]>> = {
  [B.REQUESTED]: [B.QUOTED, B.CANCELLED],
  [B.QUOTED]: [B.QUOTED, B.CONFIRMED, B.CANCELLED],
  [B.CONFIRMED]: [B.COMPLETED, B.CANCELLED],
  [B.COMPLETED]: [],
  [B.CANCELLED]: [],
};

export function assertBookingMove(from: BookingStatus, to: BookingStatus): void {
  if (!NEXT[from].includes(to)) {
    throw new AppError(
      ErrorCode.ILLEGAL_TRANSITION,
      `A booking cannot move from ${from} to ${to}`,
      HttpStatus.CONFLICT,
      { from, to, allowed: NEXT[from] },
    );
  }
}
