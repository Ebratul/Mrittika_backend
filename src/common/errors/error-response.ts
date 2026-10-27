import { z } from 'zod';

import { ErrorCode } from './error-code.js';

export const errorResponseSchema = z.object({
  statusCode: z.int().min(100).max(599).meta({ example: 400 }),
  code: z.enum(ErrorCode),
  message: z.string().meta({ example: 'Request validation failed' }),
  details: z.unknown().optional(),
  requestId: z.string().meta({ example: '3f0c2a1e-9b7d-4c55-8a51-0f6a4d9e2b11' }),
  timestamp: z.string().meta({ format: 'date-time', example: '2026-10-27T09:30:00.000Z' }),
});

export type ErrorResponse = z.infer<typeof errorResponseSchema>;
