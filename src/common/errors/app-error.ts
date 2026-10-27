import { HttpException, type HttpStatus } from '@nestjs/common';

import type { ErrorCode } from './error-code.js';

export class AppError extends HttpException {
  constructor(
    readonly code: ErrorCode,
    message: string,
    status: HttpStatus,
    readonly details?: unknown,
  ) {
    super(message, status);
  }
}
