import { describe, expect, it } from 'vitest';

import { BookingStatus } from '../../generated/prisma/client.js';
import { assertBookingMove } from './booking-transitions.js';

const B = BookingStatus;
const LEGAL = new Set([
  'REQUESTED>QUOTED',
  'REQUESTED>CANCELLED',
  'QUOTED>QUOTED',
  'QUOTED>CONFIRMED',
  'QUOTED>CANCELLED',
  'CONFIRMED>COMPLETED',
  'CONFIRMED>CANCELLED',
]);
const ALL = Object.values(B);

describe('assertBookingMove', () => {
  it.each(ALL.flatMap((from) => ALL.map((to) => [from, to] as const)))('%s → %s', (from, to) => {
    const move = () => {
      assertBookingMove(from, to);
    };
    if (LEGAL.has(`${from}>${to}`)) expect(move).not.toThrow();
    else expect(move).toThrow(expect.objectContaining({ code: 'ILLEGAL_TRANSITION' }) as Error);
  });
});
