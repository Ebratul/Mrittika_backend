import { randomUUID } from 'node:crypto';

import { HttpStatus, Injectable } from '@nestjs/common';

import { hmacSha256Hex, randomToken, sha256Hex } from '../../common/crypto/crypto.js';
import { AppError } from '../../common/errors/app-error.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import { Clock } from '../../common/time/clock.js';
import { AppConfig } from '../../config/app-config.js';
import { type Prisma, RefreshSubject } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { AuditAction, AuditEntity } from '../audit/audit-actions.js';

export type SessionSubject =
  | { type: typeof RefreshSubject.USER; userId: string }
  | { type: typeof RefreshSubject.CUSTOMER; customerId: string };

export interface ClientMeta {
  ip: string | null;
  userAgent: string | null;
}

export interface IssuedRefreshToken {
  token: string;
  expiresAt: Date;
}

/**
 * Two tabs often refresh at the same moment and present the same token. Successors are derived from the
 * token they replace (HMAC under a server key), so inside this window the duplicate request gets the very
 * same successor and both tabs end up with one cookie value. After it, presenting a rotated token is treated
 * as theft and revokes the family.
 */
export const ROTATION_GRACE_MS = 10_000;

function invalid(): AppError {
  return new AppError(
    ErrorCode.TOKEN_INVALID,
    'Invalid or expired refresh token',
    HttpStatus.UNAUTHORIZED,
  );
}

function subjectOf(row: {
  subjectType: RefreshSubject;
  userId: string | null;
  customerId: string | null;
}): SessionSubject {
  if (row.subjectType === RefreshSubject.USER && row.userId)
    return { type: RefreshSubject.USER, userId: row.userId };
  if (row.subjectType === RefreshSubject.CUSTOMER && row.customerId) {
    return { type: RefreshSubject.CUSTOMER, customerId: row.customerId };
  }
  throw invalid();
}

@Injectable()
export class RefreshTokenService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly audit: AuditService,
    private readonly config: AppConfig,
  ) {}

  private successorOf(token: string): string {
    const digest = hmacSha256Hex(this.config.get('JWT_ACCESS_SECRET'), `refresh-rotation:${token}`);
    return Buffer.from(digest, 'hex').toString('base64url');
  }

  /** Starts a new family that lives `lifetimeMs` from now. */
  async issue(
    subject: SessionSubject,
    lifetimeMs: number,
    meta: ClientMeta,
  ): Promise<IssuedRefreshToken> {
    const token = randomToken();
    const expiresAt = new Date(this.clock.now().getTime() + lifetimeMs);
    await this.prisma.refreshToken.create({
      data: {
        subjectType: subject.type,
        userId: subject.type === RefreshSubject.USER ? subject.userId : null,
        customerId: subject.type === RefreshSubject.CUSTOMER ? subject.customerId : null,
        tokenHash: sha256Hex(token),
        familyId: randomUUID(),
        expiresAt,
        ip: meta.ip,
        userAgent: meta.userAgent?.slice(0, 256) ?? null,
      },
    });
    return { token, expiresAt };
  }

  /** Swaps a live token for its successor in the same family (same absolute expiry). */
  async rotate(
    token: string,
    expected: RefreshSubject,
    meta: ClientMeta,
  ): Promise<IssuedRefreshToken & { subject: SessionSubject; familyId: string }> {
    const now = this.clock.now();
    const row = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: sha256Hex(token) },
    });
    if (row?.subjectType !== expected) throw invalid();
    const next = this.successorOf(token);
    if (row.revokedAt) {
      if (row.replacedById === null) throw invalid();
      if (now.getTime() - row.revokedAt.getTime() < ROTATION_GRACE_MS) {
        return this.sameSuccessor(row.id, next, now);
      }
      await this.revokeFamily(row.familyId);
      await this.audit.record({
        actorId: row.userId,
        action: AuditAction.RefreshReuse,
        entity: AuditEntity.RefreshToken,
        entityId: row.familyId,
        after: { subjectType: row.subjectType, customerId: row.customerId },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      throw invalid();
    }
    if (row.expiresAt <= now) throw invalid();

    const won = await this.prisma.$transaction(async (tx) => {
      // The where clause makes concurrent rotations of the same token race safely: only one wins.
      const claimed = await tx.refreshToken.updateMany({
        where: { id: row.id, revokedAt: null },
        data: { revokedAt: now },
      });
      if (claimed.count === 0) return false;
      const successor = await tx.refreshToken.create({
        data: {
          subjectType: row.subjectType,
          userId: row.userId,
          customerId: row.customerId,
          tokenHash: sha256Hex(next),
          familyId: row.familyId,
          expiresAt: row.expiresAt,
          ip: meta.ip,
          userAgent: meta.userAgent?.slice(0, 256) ?? null,
        },
      });
      await tx.refreshToken.update({ where: { id: row.id }, data: { replacedById: successor.id } });
      return true;
    });
    // Lost the race to a parallel request with the same token: that request's successor is ours too.
    if (!won) return this.sameSuccessor(row.id, next, now);
    return {
      token: next,
      expiresAt: row.expiresAt,
      subject: subjectOf(row),
      familyId: row.familyId,
    };
  }

  /** The successor already issued for this token, if it is still live and is the one derived from it. */
  private async sameSuccessor(
    id: string,
    next: string,
    now: Date,
  ): Promise<IssuedRefreshToken & { subject: SessionSubject; familyId: string }> {
    const row = await this.prisma.refreshToken.findUnique({
      where: { id },
      include: { replacedBy: true },
    });
    const successor = row?.replacedBy;
    if (
      !row ||
      successor?.revokedAt !== null ||
      successor.tokenHash !== sha256Hex(next) ||
      successor.expiresAt <= now
    ) {
      throw invalid();
    }
    return {
      token: next,
      expiresAt: successor.expiresAt,
      subject: subjectOf(row),
      familyId: row.familyId,
    };
  }

  /** Ends the family the token belongs to (logout on this device). Unknown tokens are ignored. */
  async revokeFamilyOf(token: string, expected: RefreshSubject): Promise<void> {
    const row = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: sha256Hex(token) },
    });
    if (row?.subjectType === expected) await this.revokeFamily(row.familyId);
  }

  async revokeFamily(familyId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { familyId, revokedAt: null },
      data: { revokedAt: this.clock.now() },
    });
  }

  /** Pass the caller's transaction when the revocation must commit together with a tokenVersion bump. */
  async revokeAll(
    subject: SessionSubject,
    tx: Prisma.TransactionClient = this.prisma,
  ): Promise<void> {
    await tx.refreshToken.updateMany({
      where: {
        revokedAt: null,
        ...(subject.type === RefreshSubject.USER
          ? { userId: subject.userId }
          : { customerId: subject.customerId }),
      },
      data: { revokedAt: this.clock.now() },
    });
  }
}
