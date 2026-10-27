import { HttpStatus } from '@nestjs/common';
import { z } from 'zod';

import { AppError } from './errors/app-error.js';
import { ErrorCode } from './errors/error-code.js';

export const reorderSchema = z
  .object({
    ids: z
      .array(z.uuid())
      .min(1)
      .max(500)
      .meta({ description: 'Every id in the group, in the new order' }),
  })
  .strict();
export type ReorderBody = z.infer<typeof reorderSchema>;

/** A reorder must name every member of the group exactly once, so no item is dropped or duplicated. */
export function assertSameMembers(current: readonly string[], ids: readonly string[]): void {
  const wanted = new Set(ids);
  if (
    wanted.size !== ids.length ||
    wanted.size !== current.length ||
    current.some((id) => !wanted.has(id))
  ) {
    throw new AppError(
      ErrorCode.VALIDATION_FAILED,
      'ids must list every item of the group exactly once',
      HttpStatus.BAD_REQUEST,
      [{ path: 'ids', message: `expected the ${String(current.length)} ids of this group` }],
    );
  }
}
