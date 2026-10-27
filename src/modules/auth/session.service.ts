import { HttpStatus, Injectable } from '@nestjs/common';

import { Audience, type Principal } from '../../common/auth/principal.js';
import { AppError } from '../../common/errors/app-error.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import { durationToMs } from '../../common/time/duration.js';
import { AppConfig } from '../../config/app-config.js';
import { RefreshSubject } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AccessTokenService, type IssuedAccessToken } from './access-token.service.js';
import {
  type ClientMeta,
  type IssuedRefreshToken,
  RefreshTokenService,
  type SessionSubject,
} from './refresh-token.service.js';

export interface Session extends IssuedAccessToken {
  refresh: IssuedRefreshToken;
}

const SUBJECT_TYPE: Readonly<Record<Audience, RefreshSubject>> = {
  [Audience.Staff]: RefreshSubject.USER,
  [Audience.Customer]: RefreshSubject.CUSTOMER,
};

function invalid(): AppError {
  return new AppError(
    ErrorCode.TOKEN_INVALID,
    'Invalid or expired refresh token',
    HttpStatus.UNAUTHORIZED,
  );
}

/** Access + refresh token pairs for staff and customers, and ending them. */
@Injectable()
export class SessionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfig,
    private readonly access: AccessTokenService,
    private readonly refreshTokens: RefreshTokenService,
  ) {}

  private lifetimeMs(audience: Audience): number {
    return durationToMs(
      audience === Audience.Staff
        ? this.config.get('STAFF_REFRESH_TTL')
        : this.config.get('CUSTOMER_REFRESH_TTL'),
    );
  }

  async start(subject: SessionSubject, meta: ClientMeta): Promise<Session> {
    const audience = subject.type === RefreshSubject.USER ? Audience.Staff : Audience.Customer;
    const accessToken = await this.accessFor(subject);
    const refresh = await this.refreshTokens.issue(subject, this.lifetimeMs(audience), meta);
    return { ...accessToken, refresh };
  }

  /** Rotates the refresh token and issues an access token with the subject's current role and version. */
  async refresh(token: string, audience: Audience, meta: ClientMeta): Promise<Session> {
    const rotated = await this.refreshTokens.rotate(token, SUBJECT_TYPE[audience], meta);
    try {
      const accessToken = await this.accessFor(rotated.subject);
      return { ...accessToken, refresh: { token: rotated.token, expiresAt: rotated.expiresAt } };
    } catch (error) {
      // A deactivated or blocked subject keeps no session at all.
      await this.refreshTokens.revokeFamily(rotated.familyId);
      throw error;
    }
  }

  async end(token: string, audience: Audience): Promise<void> {
    await this.refreshTokens.revokeFamilyOf(token, SUBJECT_TYPE[audience]);
  }

  /** Ends every session of the principal: access tokens through tokenVersion, refresh tokens by revoking. */
  async endAll(principal: Principal): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      if (principal.kind === 'staff') {
        await tx.user.update({
          where: { id: principal.id },
          data: { tokenVersion: { increment: 1 } },
        });
        await this.refreshTokens.revokeAll({ type: RefreshSubject.USER, userId: principal.id }, tx);
      } else {
        await tx.customer.update({
          where: { id: principal.id },
          data: { tokenVersion: { increment: 1 } },
        });
        await this.refreshTokens.revokeAll(
          { type: RefreshSubject.CUSTOMER, customerId: principal.id },
          tx,
        );
      }
    });
  }

  private async accessFor(subject: SessionSubject): Promise<IssuedAccessToken> {
    if (subject.type === RefreshSubject.USER) {
      const user = await this.prisma.db.user.findUnique({ where: { id: subject.userId } });
      if (!user?.isActive) throw invalid();
      return this.access.issue({
        sub: user.id,
        typ: Audience.Staff,
        tv: user.tokenVersion,
        role: user.role,
      });
    }
    const customer = await this.prisma.db.customer.findUnique({
      where: { id: subject.customerId },
    });
    if (!customer || customer.isBlocked) throw invalid();
    return this.access.issue({
      sub: customer.id,
      typ: Audience.Customer,
      tv: customer.tokenVersion,
    });
  }
}
