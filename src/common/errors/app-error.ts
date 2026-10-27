import { HttpException, type HttpStatus } from '@nestjs/common';

import type { ErrorCode } from './error-code.js';

export class AppError extends HttpException {
  constructor(
    readonly code: ErrorCode,
    message: string,
    status: HttpStatus,
    readonly details?: unknown,
    /** Sent with the error response, e.g. Retry-After on 429. */
    readonly headers?: Readonly<Record<string, string>>,
  ) {
    super(message, status);
  }
}
