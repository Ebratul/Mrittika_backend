import { HttpStatus, Injectable } from '@nestjs/common';

import type { StaffPrincipal } from '../../common/auth/principal.js';
import { temporaryPassword } from '../../common/crypto/crypto.js';
import { Paginated } from '../../common/dto/paginated.js';
import { AppError } from '../../common/errors/app-error.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import { Prisma, RefreshSubject, type User, UserRole } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditContext } from '../audit/audit-context.js';
import { LoginAttemptsService } from '../auth/login-attempts.service.js';
import { PasswordService } from '../auth/password.service.js';
import { RefreshTokenService } from '../auth/refresh-token.service.js';
import type {
  StaffCreateBody,
  StaffCreated,
  StaffDto,
  StaffListQuery,
  StaffUpdateBody,
  TemporaryPassword,
} from './user.interface.js';
import { toStaffDto } from './user.mappers.js';

// Arbitrary constant naming the advisory lock that guards "at least one active SUPER_ADMIN".
const SUPER_ADMIN_LOCK = 4_704_001;

function notFound(): AppError {
  return new AppError(ErrorCode.NOT_FOUND, 'Staff member not found', HttpStatus.NOT_FOUND);
}

function lastSuperAdmin(): AppError {
  return new AppError(
    ErrorCode.LAST_SUPER_ADMIN,
    'At least one active SUPER_ADMIN must remain',
    HttpStatus.CONFLICT,
  );
}

@Injectable()
export class StaffService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly attempts: LoginAttemptsService,
    private readonly refreshTokens: RefreshTokenService,
    private readonly audit: AuditContext,
  ) {}

  async list(query: StaffListQuery): Promise<Paginated<StaffDto>> {
    const where: Prisma.UserWhereInput = {
      role: query.role,
      isActive: query.isActive,
      ...(query.q && {
        OR: [
          { email: { contains: query.q, mode: 'insensitive' } },
          { name: { contains: query.q, mode: 'insensitive' } },
        ],
      }),
    };
    const [rows, total] = await Promise.all([
      this.prisma.db.user.findMany({
        where,
        orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.db.user.count({ where }),
    ]);
    return new Paginated(rows.map(toStaffDto), total, query.page, query.pageSize);
  }

  async get(id: string): Promise<StaffDto> {
    return toStaffDto(await this.load(id));
  }

  async create(body: StaffCreateBody): Promise<StaffCreated> {
    const email = body.email.trim().toLowerCase();
    // The bare client sees removed accounts too: their email stays taken.
    if (await this.prisma.user.findUnique({ where: { email }, select: { id: true } })) {
      throw new AppError(
        ErrorCode.CONFLICT,
        'An account with this email already exists',
        HttpStatus.CONFLICT,
      );
    }
    await this.assertRiderLink(body.role, body.riderId ?? null, null);
    const password = temporaryPassword();
    const user = await this.prisma.user.create({
      data: {
        email,
        name: body.name,
        phone: body.phone ?? null,
        role: body.role,
        riderId: body.riderId ?? null,
        passwordHash: await this.passwords.hash(password),
        mustChangePassword: true,
      },
    });
    return { user: toStaffDto(user), temporaryPassword: password };
  }

  async update(id: string, body: StaffUpdateBody): Promise<StaffDto> {
    const before = await this.load(id);
    this.audit.setBefore(toStaffDto(before));
    const role = body.role ?? before.role;
    if (body.riderId && role !== UserRole.RIDER) {
      throw new AppError(
        ErrorCode.UNPROCESSABLE,
        'Only RIDER accounts link to a rider',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }
    const riderId =
      role === UserRole.RIDER ? (body.riderId !== undefined ? body.riderId : before.riderId) : null;
    await this.assertRiderLink(role, riderId, before.id);
    const demotesSuperAdmin = before.role === UserRole.SUPER_ADMIN && role !== UserRole.SUPER_ADMIN;
    const user = await this.prisma.$transaction(async (tx) => {
      if (demotesSuperAdmin && before.isActive) await this.assertAnotherActiveSuperAdmin(tx, id);
      return tx.user.update({
        where: { id },
        data: {
          name: body.name,
          phone: body.phone,
          role,
          riderId,
          // A new role must take effect now, not when the current access token expires.
          ...(role !== before.role && { tokenVersion: { increment: 1 } }),
        },
      });
    });
    return toStaffDto(user);
  }

  async resetPassword(id: string): Promise<TemporaryPassword> {
    const user = await this.load(id);
    const password = temporaryPassword();
    const passwordHash = await this.passwords.hash(password);
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id },
        data: { passwordHash, mustChangePassword: true, tokenVersion: { increment: 1 } },
      });
      await this.refreshTokens.revokeAll({ type: RefreshSubject.USER, userId: id }, tx);
    });
    await this.attempts.clear(user.email, user.id);
    return { temporaryPassword: password };
  }

  async deactivate(id: string, actor: StaffPrincipal): Promise<StaffDto> {
    if (id === actor.id) {
      throw new AppError(
        ErrorCode.CONFLICT,
        'You cannot deactivate your own account',
        HttpStatus.CONFLICT,
      );
    }
    const before = await this.load(id);
    this.audit.setBefore(toStaffDto(before));
    const user = await this.prisma.$transaction(async (tx) => {
      if (before.role === UserRole.SUPER_ADMIN && before.isActive) {
        await this.assertAnotherActiveSuperAdmin(tx, id);
      }
      const updated = await tx.user.update({
        where: { id },
        data: { isActive: false, tokenVersion: { increment: 1 } },
      });
      await this.refreshTokens.revokeAll({ type: RefreshSubject.USER, userId: id }, tx);
      return updated;
    });
    return toStaffDto(user);
  }

  async activate(id: string): Promise<StaffDto> {
    const before = await this.load(id);
    this.audit.setBefore(toStaffDto(before));
    return toStaffDto(await this.prisma.user.update({ where: { id }, data: { isActive: true } }));
  }

  private async load(id: string): Promise<User> {
    const user = await this.prisma.db.user.findUnique({ where: { id } });
    if (!user) throw notFound();
    return user;
  }

  /**
   * Serialises every change that could remove a SUPER_ADMIN: two admins demoting or deactivating each
   * other at the same moment would otherwise both see the other one still active.
   */
  private async assertAnotherActiveSuperAdmin(
    tx: Prisma.TransactionClient,
    exceptId: string,
  ): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${SUPER_ADMIN_LOCK}::bigint)`;
    const others = await tx.user.count({
      where: { role: UserRole.SUPER_ADMIN, isActive: true, deletedAt: null, id: { not: exceptId } },
    });
    if (others === 0) throw lastSuperAdmin();
  }

  private async assertRiderLink(
    role: UserRole,
    riderId: string | null,
    userId: string | null,
  ): Promise<void> {
    if (role !== UserRole.RIDER) {
      if (riderId) {
        throw new AppError(
          ErrorCode.UNPROCESSABLE,
          'Only RIDER accounts link to a rider',
          HttpStatus.UNPROCESSABLE_ENTITY,
        );
      }
      return;
    }
    if (!riderId) {
      throw new AppError(
        ErrorCode.UNPROCESSABLE,
        'A RIDER account needs riderId',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }
    const rider = await this.prisma.db.rider.findUnique({
      where: { id: riderId },
      select: { id: true, user: { select: { id: true } } },
    });
    if (!rider) {
      throw new AppError(
        ErrorCode.UNPROCESSABLE,
        'Rider not found',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }
    if (rider.user && rider.user.id !== userId) {
      throw new AppError(
        ErrorCode.CONFLICT,
        'This rider already has an account',
        HttpStatus.CONFLICT,
      );
    }
  }
}
