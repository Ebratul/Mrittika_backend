import { type CanActivate, type ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';

import { ALLOW_PENDING_PASSWORD_KEY, AUDIENCES_KEY } from '../../../common/auth/decorators.js';
import {
  Audience,
  type AuthenticatedRequest,
  type Principal,
} from '../../../common/auth/principal.js';
import { IS_PUBLIC_KEY } from '../../../common/decorators/public.decorator.js';
import { AppError } from '../../../common/errors/app-error.js';
import { ErrorCode } from '../../../common/errors/error-code.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { type AccessClaims, AccessTokenService } from '../access-token.service.js';

function invalid(): AppError {
  return new AppError(ErrorCode.TOKEN_INVALID, 'Invalid or expired token', HttpStatus.UNAUTHORIZED);
}

function bearerToken(request: Request): string | undefined {
  const [scheme, token] = (request.get('authorization') ?? '').split(' ');
  return scheme?.toLowerCase() === 'bearer' && token ? token : undefined;
}

/**
 * Every route needs a valid access token unless it is @Public(). The token's audience must be one the
 * route accepts (staff only, unless @Audiences says otherwise), and its version must match the account's
 * tokenVersion, so deactivation, blocking and password changes end sessions immediately.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: AccessTokenService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    const request = context.switchToHttp().getRequest<Request & AuthenticatedRequest>();
    const token = bearerToken(request);
    if (this.reflector.getAllAndOverride<boolean | undefined>(IS_PUBLIC_KEY, targets)) {
      // A public route that names audiences (checkout) also serves signed-in callers; a token that is
      // sent must be valid, so a stale session is reported instead of silently checking out as a guest.
      const optional = this.reflector.getAllAndOverride<Audience[] | undefined>(
        AUDIENCES_KEY,
        targets,
      );
      const [first, ...rest] = optional ?? [];
      if (token && first)
        request.principal = await this.principalFor(this.tokens.verify(token, [first, ...rest]));
      return true;
    }

    if (!token) {
      throw new AppError(
        ErrorCode.UNAUTHORIZED,
        'Authentication required',
        HttpStatus.UNAUTHORIZED,
      );
    }
    const [first, ...rest] =
      this.reflector.getAllAndOverride<Audience[] | undefined>(AUDIENCES_KEY, targets) ?? [];
    const audiences: [Audience, ...Audience[]] = first ? [first, ...rest] : [Audience.Staff];
    const principal = await this.principalFor(this.tokens.verify(token, audiences));

    const allowPending = this.reflector.getAllAndOverride<boolean | undefined>(
      ALLOW_PENDING_PASSWORD_KEY,
      targets,
    );
    if (principal.kind === 'staff' && principal.mustChangePassword && !allowPending) {
      throw new AppError(
        ErrorCode.MUST_CHANGE_PASSWORD,
        'Change the temporary password before continuing',
        HttpStatus.FORBIDDEN,
      );
    }
    request.principal = principal;
    return true;
  }

  private async principalFor(claims: AccessClaims): Promise<Principal> {
    if (claims.typ === Audience.Staff) {
      const user = await this.prisma.db.user.findUnique({
        where: { id: claims.sub },
        select: {
          id: true,
          role: true,
          email: true,
          name: true,
          isActive: true,
          tokenVersion: true,
          mustChangePassword: true,
        },
      });
      if (!user?.isActive || user.tokenVersion !== claims.tv) throw invalid();
      return {
        kind: 'staff',
        id: user.id,
        role: user.role,
        email: user.email,
        name: user.name,
        mustChangePassword: user.mustChangePassword,
      };
    }
    const customer = await this.prisma.db.customer.findUnique({
      where: { id: claims.sub },
      select: { id: true, phone: true, isBlocked: true, tokenVersion: true },
    });
    if (!customer || customer.isBlocked || customer.tokenVersion !== claims.tv) throw invalid();
    return { kind: 'customer', id: customer.id, phone: customer.phone };
  }
}
