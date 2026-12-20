import type { z } from 'zod';

import type {
  programMenuSchema,
  programMenuUpdateSchema,
  programMenuWriteSchema,
  setMenuSchema,
  setMenuUpdateSchema,
  setMenuWriteSchema,
} from './menu.schemas.js';

export type ProgramMenuDto = z.infer<typeof programMenuSchema>;

export type SetMenuDto = z.infer<typeof setMenuSchema>;

export type ProgramMenuWrite = z.infer<typeof programMenuWriteSchema>;

export type ProgramMenuUpdate = z.infer<typeof programMenuUpdateSchema>;

export type SetMenuWrite = z.infer<typeof setMenuWriteSchema>;

export type SetMenuUpdate = z.infer<typeof setMenuUpdateSchema>;
