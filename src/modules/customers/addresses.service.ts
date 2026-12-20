import { HttpStatus, Injectable } from '@nestjs/common';

import { AppError } from '../../common/errors/app-error.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { AddressCreateBody, AddressDto, AddressUpdateBody } from './customer.interface.js';
import { type AddressWithZone, toAddressDto, ZONE_REF } from './customer.mappers.js';

export const MAX_ADDRESSES = 20;

function notFound(): AppError {
  return new AppError(ErrorCode.NOT_FOUND, 'Address not found', HttpStatus.NOT_FOUND);
}

/**
 * A customer's saved addresses. Every query is scoped by the customer id from the token, so another
 * customer's address id is simply not found.
 */
@Injectable()
export class AddressesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(customerId: string): Promise<AddressDto[]> {
    const rows = await this.prisma.db.customerAddress.findMany({
      where: { customerId },
      include: { zone: ZONE_REF },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
    });
    return rows.map(toAddressDto);
  }

  async create(customerId: string, body: AddressCreateBody): Promise<AddressDto> {
    await this.assertZoneAvailable(body.zoneId);
    const existing = await this.prisma.db.customerAddress.count({ where: { customerId } });
    if (existing >= MAX_ADDRESSES) {
      throw new AppError(
        ErrorCode.UNPROCESSABLE,
        `At most ${String(MAX_ADDRESSES)} addresses can be saved`,
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }
    // The first address is always the default: a customer with addresses always has exactly one.
    const isDefault = existing === 0 || body.isDefault === true;
    const created = await this.prisma.$transaction(async (tx) => {
      if (isDefault) await this.clearDefault(tx, customerId);
      return tx.customerAddress.create({
        data: {
          customerId,
          zoneId: body.zoneId,
          label: body.label ?? null,
          addressLine: body.addressLine,
          landmark: body.landmark ?? null,
          isDefault,
        },
        include: { zone: ZONE_REF },
      });
    });
    return toAddressDto(created);
  }

  async update(customerId: string, id: string, body: AddressUpdateBody): Promise<AddressDto> {
    const current = await this.load(customerId, id);
    if (current.isDefault && body.isDefault === false) {
      throw new AppError(
        ErrorCode.UNPROCESSABLE,
        'Make another address the default instead',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }
    if (body.zoneId) await this.assertZoneAvailable(body.zoneId);
    const updated = await this.prisma.$transaction(async (tx) => {
      if (body.isDefault) await this.clearDefault(tx, customerId);
      return tx.customerAddress.update({
        where: { id },
        data: {
          zoneId: body.zoneId,
          label: body.label,
          addressLine: body.addressLine,
          landmark: body.landmark,
          isDefault: body.isDefault,
        },
        include: { zone: ZONE_REF },
      });
    });
    return toAddressDto(updated);
  }

  /** Soft delete; the oldest remaining address becomes the default when the default goes. */
  async remove(customerId: string, id: string): Promise<void> {
    const address = await this.load(customerId, id);
    await this.prisma.$transaction(async (tx) => {
      await tx.customerAddress.update({
        where: { id },
        data: { deletedAt: new Date(), isDefault: false },
      });
      if (!address.isDefault) return;
      const next = await tx.customerAddress.findFirst({
        where: { customerId, deletedAt: null },
        orderBy: { createdAt: 'asc' },
      });
      if (next)
        await tx.customerAddress.update({ where: { id: next.id }, data: { isDefault: true } });
    });
  }

  private async load(customerId: string, id: string): Promise<AddressWithZone> {
    const address = await this.prisma.db.customerAddress.findFirst({
      where: { id, customerId },
      include: { zone: ZONE_REF },
    });
    if (!address) throw notFound();
    return address;
  }

  private async assertZoneAvailable(zoneId: string): Promise<void> {
    const zone = await this.prisma.db.deliveryZone.findFirst({
      where: { id: zoneId, isActive: true },
      select: { id: true },
    });
    if (!zone) {
      throw new AppError(
        ErrorCode.UNPROCESSABLE,
        'We do not deliver to this zone',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }
  }

  private async clearDefault(
    tx: Parameters<Parameters<PrismaService['$transaction']>[0]>[0],
    customerId: string,
  ): Promise<void> {
    await tx.customerAddress.updateMany({
      where: { customerId, isDefault: true },
      data: { isDefault: false },
    });
  }
}
