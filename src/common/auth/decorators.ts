import {
  createParamDecorator,
  type ExecutionContext,
  HttpStatus,
  SetMetadata,
} from '@nestjs/common';

import type { UserRole } from '../../generated/prisma/client.js';
import { AppError } from '../errors/app-error.js';
import { ErrorCode } from '../errors/error-code.js';
import type { Permission } from './permissions.js';
import type {
  Audience,
  AuthenticatedRequest,
  CustomerPrincipal,
  StaffPrincipal,
} from './principal.js';

export const AUDIENCES_KEY = 'auth:audiences';
export const PERMISSIONS_KEY = 'auth:permissions';
export const ROLES_KEY = 'auth:roles';
export const CSRF_KEY = 'auth:csrf';
export const ALLOW_PENDING_PASSWORD_KEY = 'auth:allowPendingPassword';

/** Token audiences a route accepts. Without it a route accepts staff tokens only. */
export const Audiences = (...audiences: Audience[]): MethodDecorator & ClassDecorator =>
  SetMetadata(AUDIENCES_KEY, audiences);

/** Staff route that needs every listed permission (from permissions.ts). */
export const Permissions = (...permissions: Permission[]): MethodDecorator & ClassDecorator =>
  SetMetadata(PERMISSIONS_KEY, permissions);

/** Staff route open to any of the listed roles. Prefer Permissions; this is for role-shaped rules. */
export const Roles = (...roles: UserRole[]): MethodDecorator & ClassDecorator =>
  SetMetadata(ROLES_KEY, roles);

/** Route that reads or sets a refresh cookie: needs X-Requested-With and an allowed Origin. */
export const CsrfProtected = (): MethodDecorator & ClassDecorator => SetMetadata(CSRF_KEY, true);

/** Reachable by staff who still have to replace a temporary password. */
export const AllowPendingPasswordChange = (): MethodDecorator & ClassDecorator =>
  SetMetadata(ALLOW_PENDING_PASSWORD_KEY, true);

function principalOf(context: ExecutionContext): AuthenticatedRequest['principal'] {
  return context.switchToHttp().getRequest<AuthenticatedRequest>().principal;
}

export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): StaffPrincipal => {
    const principal = principalOf(context);
    if (principal?.kind !== 'staff') {
      throw new AppError(
        ErrorCode.UNAUTHORIZED,
        'Staff authentication required',
        HttpStatus.UNAUTHORIZED,
      );
    }
    return principal;
  },
);

export const CurrentCustomer = createParamDecorator(
  (_data: unknown, context: ExecutionContext): CustomerPrincipal => {
    const principal = principalOf(context);
    if (principal?.kind !== 'customer') {
      throw new AppError(
        ErrorCode.UNAUTHORIZED,
        'Customer authentication required',
        HttpStatus.UNAUTHORIZED,
      );
    }
    return principal;
  },
);

/** On a public route that names audiences: the signed-in caller, or undefined for a guest. */
export const OptionalPrincipal = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthenticatedRequest['principal'] =>
    principalOf(context),
);

export const CurrentPrincipal = createParamDecorator(
  (_data: unknown, context: ExecutionContext) => {
    const principal = principalOf(context);
    if (!principal) {
      throw new AppError(
        ErrorCode.UNAUTHORIZED,
        'Authentication required',
        HttpStatus.UNAUTHORIZED,
      );
    }
    return principal;
  },
);
