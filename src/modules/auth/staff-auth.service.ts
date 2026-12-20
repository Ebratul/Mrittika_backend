import { HttpStatus, Injectable } from '@nestjs/common';

import { passwordProblems } from '../../common/auth/password-policy.js';
import type { StaffPrincipal } from '../../common/auth/principal.js';
import { AppError } from '../../common/errors/app-error.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import { Clock } from '../../common/time/clock.js';
import { RefreshSubject } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { AuditAction, AuditEntity } from '../audit/audit-actions.js';
import type { StaffDto } from '../users/user.interface.js';
import { toStaffDto } from '../users/user.mappers.js';
import type { ClientMeta, Session } from './auth.interface.js';
import { LoginAttemptsService } from './login-attempts.service.js';
import { PasswordService } from './password.service.js';
import { RefreshTokenService } from './refresh-token.service.js';
import { SessionService } from './session.service.js';

function invalidCredentials(): AppError {
  return new AppError(
    ErrorCode.INVALID_CREDENTIALS,
    'Email or password is incorrect',
    HttpStatus.UNAUTHORIZED,
  );
}

@Injectable()
export class StaffAuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly attempts: LoginAttemptsService,
    private readonly sessions: SessionService,
    private readonly refreshTokens: RefreshTokenService,
    private readonly audit: AuditService,
    private readonly clock: Clock,
  ) {}

  /**
   * One generic failure for unknown email, wrong password and inactive account, with the same work done in
   * each case, so the response says nothing about which emails exist.
   */
  async login(
    emailInput: string,
    password: string,
    meta: ClientMeta,
  ): Promise<Session & { user: StaffDto }> {
    const email = emailInput.trim().toLowerCase();
    const attempt = await this.attempts.reserve(email, meta.ip);
    const user = await this.prisma.db.user.findUnique({ where: { email } });
    const passwordOk = user
      ? await this.passwords.verify(user.passwordHash, password)
      : await this.passwords.verifyAgainstDummy(password);

    if (!user || !passwordOk || !user.isActive) {
      await this.attempts.recordFailure(attempt, user?.id ?? null);
      await this.audit.record({
        actorId: null,
        action: AuditAction.LoginFailed,
        entity: AuditEntity.User,
        entityId: user?.id ?? 'unknown',
        after: {
          emailRef: this.attempts.emailRef(email),
          network: attempt.network,
          reason: !user ? 'unknown_email' : !passwordOk ? 'wrong_password' : 'inactive',
        },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      throw invalidCredentials();
    }

    await this.attempts.succeed(attempt, user.id);
    const signedIn = await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: this.clock.now() },
    });
    const session = await this.sessions.start({ type: RefreshSubject.USER, userId: user.id }, meta);
    await this.audit.record({
      actorId: user.id,
      action: AuditAction.LoginSucceeded,
      entity: AuditEntity.User,
      entityId: user.id,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return { ...session, user: toStaffDto(signedIn) };
  }

  /** Ends every other session (tokenVersion and refresh tokens) and starts a fresh one. */
  async changePassword(
    principal: StaffPrincipal,
    currentPassword: string,
    newPassword: string,
    meta: ClientMeta,
  ): Promise<Session> {
    const user = await this.prisma.db.user.findUniqueOrThrow({ where: { id: principal.id } });
    const attempt = await this.attempts.reserve(user.email, meta.ip);
    if (!(await this.passwords.verify(user.passwordHash, currentPassword))) {
      await this.attempts.recordFailure(attempt, user.id);
      throw invalidCredentials();
    }
    const problems = passwordProblems(newPassword, { email: user.email, name: user.name });
    if (newPassword === currentPassword) problems.push('must differ from the current password');
    if (problems.length > 0) {
      throw new AppError(
        ErrorCode.PASSWORD_POLICY,
        'The new password does not meet the password policy',
        HttpStatus.UNPROCESSABLE_ENTITY,
        problems.map((message) => ({ path: 'newPassword', message })),
      );
    }

    const passwordHash = await this.passwords.hash(newPassword);
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: {
          passwordHash,
          passwordChangedAt: this.clock.now(),
          mustChangePassword: false,
          tokenVersion: { increment: 1 },
        },
      });
      await this.refreshTokens.revokeAll({ type: RefreshSubject.USER, userId: user.id }, tx);
    });
    await this.attempts.succeed(attempt, user.id);
    return this.sessions.start({ type: RefreshSubject.USER, userId: user.id }, meta);
  }
}
