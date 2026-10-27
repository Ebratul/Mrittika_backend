import { type CanActivate, type ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { PERMISSIONS_KEY, ROLES_KEY } from '../../../common/auth/decorators.js';
import { type Permission, roleHas } from '../../../common/auth/permissions.js';
import type { AuthenticatedRequest } from '../../../common/auth/principal.js';
import { AppError } from '../../../common/errors/app-error.js';
import { ErrorCode } from '../../../common/errors/error-code.js';
import type { UserRole } from '../../../generated/prisma/client.js';

/** Runs after AuthGuard: a route with @Permissions or @Roles needs a staff principal that has them. */
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const targets = [context.getHandler(), context.getClass()];
    const permissions = this.reflector.getAllAndOverride<Permission[] | undefined>(
      PERMISSIONS_KEY,
      targets,
    );
    const roles = this.reflector.getAllAndOverride<UserRole[] | undefined>(ROLES_KEY, targets);
    if (!permissions && !roles) return true;

    const { principal } = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const allowed =
      principal?.kind === 'staff' &&
      (!permissions || roleHas(principal.role, permissions)) &&
      (!roles || roles.includes(principal.role));
    if (!allowed) {
      throw new AppError(
        ErrorCode.FORBIDDEN,
        'You do not have permission for this action',
        HttpStatus.FORBIDDEN,
      );
    }
    return true;
  }
}
