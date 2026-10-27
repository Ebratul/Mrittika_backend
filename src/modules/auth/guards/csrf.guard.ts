import { type CanActivate, type ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';

import { CSRF_KEY } from '../../../common/auth/decorators.js';
import { AppError } from '../../../common/errors/app-error.js';
import { ErrorCode } from '../../../common/errors/error-code.js';
import { AppConfig } from '../../../config/app-config.js';

export const CSRF_HEADER = 'x-requested-with';
export const CSRF_HEADER_VALUE = 'mcs';

function originOf(request: Request): string | undefined {
  const origin = request.get('origin');
  if (origin) return origin;
  const referer = request.get('referer');
  return referer && URL.canParse(referer) ? new URL(referer).origin : undefined;
}

/**
 * Cookie routes need a custom header (which forces a CORS preflight only allowed origins pass) and an
 * allowed Origin or Referer. SameSite=Lax already keeps the cookie off cross-site POSTs; this covers
 * same-site subdomains and old browsers.
 */
@Injectable()
export class CsrfGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly config: AppConfig,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<boolean | undefined>(CSRF_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required) return true;
    const request = context.switchToHttp().getRequest<Request>();
    const origin = originOf(request);
    if (
      request.get(CSRF_HEADER) !== CSRF_HEADER_VALUE ||
      !origin ||
      !this.config.get('CORS_ORIGINS').includes(origin)
    ) {
      throw new AppError(
        ErrorCode.CSRF_FAILED,
        'Cross-site request rejected',
        HttpStatus.FORBIDDEN,
      );
    }
    return true;
  }
}
