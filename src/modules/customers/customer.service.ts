import { HttpStatus, Injectable } from '@nestjs/common';

import { Paginated } from '../../common/dto/paginated.js';
import { AppError } from '../../common/errors/app-error.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import { normalizeBdPhone } from '../../common/phone/bd-phone.js';
import { type Customer, type Prisma, RefreshSubject } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditContext } from '../audit/audit-context.js';
import { RefreshTokenService } from '../auth/refresh-token.service.js';
import { AddressesService } from './addresses.service.js';
import type {
  CustomerAdminUpdateBody,
  CustomerDetailDto,
  CustomerListQuery,
  CustomerSummaryDto,
  ProfileDto,
  ProfileUpdateBody,
} from './customer.interface.js';
import { toAddressDto, toCustomerSummary, ZONE_REF } from './customer.mappers.js';

const BANGLA_DIGITS = '০১২৩৪৫৬৭৮৯';

function notFound(): AppError {
  return new AppError(ErrorCode.NOT_FOUND, 'Customer not found', HttpStatus.NOT_FOUND);
}

/** Digits of a search term, Bangla digits included, or null when it is not a phone fragment. */
function phoneFragment(term: string): string | null {
  const digits = term
    .replace(/[০-৯]/g, (digit) => String(BANGLA_DIGITS.indexOf(digit)))
    .replace(/^\+?880/, '0')
    .replace(/[\s\-.()]/g, '');
  return /^\d{3,11}$/.test(digits) ? digits : null;
}

@Injectable()
export class CustomersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly addresses: AddressesService,
    private readonly refreshTokens: RefreshTokenService,
    private readonly audit: AuditContext,
  ) {}

  /** For checkout (Phase 6): the customer with this phone, created when new. A known name is kept. */
  async upsertGuestByPhone(phoneInput: string, name?: string): Promise<Customer> {
    const phone = normalizeBdPhone(phoneInput);
    if (!phone) {
      throw new AppError(
        ErrorCode.VALIDATION_FAILED,
        'Not a Bangladeshi mobile number',
        HttpStatus.BAD_REQUEST,
        [{ path: 'phone', message: 'must be a Bangladeshi mobile number such as 01712345678' }],
      );
    }
    const customer = await this.prisma.customer.upsert({
      where: { phone },
      create: { phone, name: name ?? null },
      update: {},
    });
    if (name && !customer.name) {
      return this.prisma.customer.update({ where: { id: customer.id }, data: { name } });
    }
    return customer;
  }

  async profile(customerId: string): Promise<ProfileDto> {
    const customer = await this.prisma.db.customer.findUnique({ where: { id: customerId } });
    if (!customer) throw notFound();
    return {
      id: customer.id,
      phone: customer.phone,
      name: customer.name,
      email: customer.email,
      addresses: await this.addresses.list(customerId),
    };
  }

  async updateProfile(customerId: string, body: ProfileUpdateBody): Promise<ProfileDto> {
    await this.prisma.customer.update({
      where: { id: customerId },
      data: { name: body.name, email: body.email?.toLowerCase() ?? body.email },
    });
    return this.profile(customerId);
  }

  async search(query: CustomerListQuery): Promise<Paginated<CustomerSummaryDto>> {
    const digits = query.q ? phoneFragment(query.q) : null;
    const where: Prisma.CustomerWhereInput = {
      isBlocked: query.isBlocked,
      ...(query.q && {
        OR: [
          ...(digits ? [{ phone: { contains: digits } }] : []),
          { name: { contains: query.q, mode: 'insensitive' as const } },
        ],
      }),
    };
    const [rows, total] = await Promise.all([
      this.prisma.db.customer.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.db.customer.count({ where }),
    ]);
    return new Paginated(rows.map(toCustomerSummary), total, query.page, query.pageSize);
  }

  async detail(id: string): Promise<CustomerDetailDto> {
    const customer = await this.prisma.db.customer.findUnique({
      where: { id },
      include: {
        addresses: {
          where: { deletedAt: null },
          include: { zone: ZONE_REF },
          orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
        },
        _count: { select: { orders: true } },
      },
    });
    if (!customer) throw notFound();
    return {
      ...toCustomerSummary(customer),
      notes: customer.notes,
      orderCount: customer._count.orders,
      addresses: customer.addresses.map(toAddressDto),
    };
  }

  async adminUpdate(id: string, body: CustomerAdminUpdateBody): Promise<CustomerDetailDto> {
    this.audit.setBefore(await this.detail(id));
    await this.prisma.customer.update({
      where: { id },
      data: { name: body.name, email: body.email?.toLowerCase() ?? body.email, notes: body.notes },
    });
    return this.detail(id);
  }

  /** Blocks sign-in and ends every session at once. */
  async block(id: string, reason: string): Promise<CustomerDetailDto> {
    const before = await this.detail(id);
    this.audit.setBefore(before);
    await this.prisma.$transaction(async (tx) => {
      await tx.customer.update({
        where: { id },
        data: { isBlocked: true, tokenVersion: { increment: 1 } },
      });
      await this.refreshTokens.revokeAll({ type: RefreshSubject.CUSTOMER, customerId: id }, tx);
    });
    const after = await this.detail(id);
    this.audit.setAfter({ ...after, reason });
    return after;
  }

  async unblock(id: string): Promise<CustomerDetailDto> {
    this.audit.setBefore(await this.detail(id));
    await this.prisma.customer.update({ where: { id }, data: { isBlocked: false } });
    return this.detail(id);
  }
}
