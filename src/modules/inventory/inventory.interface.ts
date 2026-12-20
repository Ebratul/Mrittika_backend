import type { z } from 'zod';

import type {
  itemCreateSchema,
  itemSchema,
  itemUpdateSchema,
  movementCreateSchema,
  movementSchema,
  statementRowSchema,
  statementSchema,
} from './inventory.schemas.js';

export type ItemCreate = z.infer<typeof itemCreateSchema>;

export type ItemUpdate = z.infer<typeof itemUpdateSchema>;

export type ItemDto = z.infer<typeof itemSchema>;

export type MovementCreate = z.infer<typeof movementCreateSchema>;

export type MovementDto = z.infer<typeof movementSchema>;

export type StatementRow = z.infer<typeof statementRowSchema>;

export type StatementDto = z.infer<typeof statementSchema>;
