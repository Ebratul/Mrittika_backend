import { applyDecorators } from '@nestjs/common';
import { ApiHeader, ApiResponse } from '@nestjs/swagger';

import { CSRF_HEADER_VALUE } from './guards/csrf.guard.js';

export const ERROR_SCHEMA = { schema: { $ref: '#/components/schemas/ErrorResponse' } };

/** Documents error statuses that share the ErrorResponse body. */
export function ApiErrors(
  ...responses: [status: number, description: string][]
): MethodDecorator & ClassDecorator {
  return applyDecorators(
    ...responses.map(([status, description]) =>
      ApiResponse({ status, description, ...ERROR_SCHEMA }),
    ),
  );
}

/** The header and Origin check every refresh-cookie route needs. */
export function ApiCsrf(): MethodDecorator {
  return applyDecorators(
    ApiHeader({
      name: 'X-Requested-With',
      required: true,
      description: `Must be "${CSRF_HEADER_VALUE}"; the Origin (or Referer) must be an allowed frontend origin`,
      schema: { type: 'string', enum: [CSRF_HEADER_VALUE] },
    }),
    ApiErrors([403, 'CSRF_FAILED: missing X-Requested-With header or origin not allowed']),
  );
}
