import { HttpStatus, Injectable } from '@nestjs/common';

import { CacheTag } from '../../common/cache/cache-tags.js';
import { CacheVersionService } from '../../common/cache/cache-version.service.js';
import { AppError } from '../../common/errors/app-error.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import { type Locale, pick } from '../../common/i18n/locale.js';
import { assertSameMembers } from '../../common/reorder.js';
import { slugify, slugSource, uniqueSlug } from '../../common/slug/slug.js';
import type { DeliveryZone, Rider } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditContext } from '../audit/audit-context.js';
import type {
  RiderCreate,
  RiderDto,
  RiderUpdate,
  ZoneCreate,
  ZoneDto,
  ZoneUpdate,
} from './delivery.interface.js';

function toZone(row: DeliveryZone, locale: Locale): ZoneDto {
  return {
    id: row.id,
    slug: row.slug,
    nameBn: row.nameBn,
    nameEn: row.nameEn,
    name: pick(locale, row.nameBn, row.nameEn),
    suggestedCharge: row.suggestedCharge.toFixed(2),
    isActive: row.isActive,
    sortOrder: row.sortOrder,
  };
}

function toRider(row: Rider & { user: { id: string } | null }): RiderDto {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    isActive: row.isActive,
    notes: row.notes,
    hasAccount: row.user !== null,
  };
}

const RIDER_INCLUDE = { user: { select: { id: true } } } as const;

@Injectable()
export class DeliveryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditContext,
    private readonly cache: CacheVersionService,
  ) {}

  async zones(locale: Locale, includeInactive = false): Promise<ZoneDto[]> {
    const rows = await this.prisma.db.deliveryZone.findMany({
      where: includeInactive ? {} : { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    });
    return rows.map((row) => toZone(row, locale));
  }

  private async loadZone(id: string): Promise<DeliveryZone> {
    const row = await this.prisma.db.deliveryZone.findUnique({ where: { id } });
    if (!row)
      throw new AppError(ErrorCode.NOT_FOUND, 'Delivery zone not found', HttpStatus.NOT_FOUND);
    return row;
  }

  private zoneSlugTaken(exceptId?: string) {
    return async (slug: string) =>
      (await this.prisma.deliveryZone.count({
        where: { slug, ...(exceptId && { id: { not: exceptId } }) },
      })) > 0;
  }

  async createZone(body: ZoneCreate): Promise<ZoneDto> {
    const slug =
      body.slug ??
      (await uniqueSlug(slugify(slugSource(body.nameBn, body.nameEn)), this.zoneSlugTaken()));
    const last = await this.prisma.db.deliveryZone.aggregate({ _max: { sortOrder: true } });
    const row = await this.prisma.deliveryZone.create({
      data: { ...body, slug, sortOrder: (last._max.sortOrder ?? -1) + 1 },
    });
    await this.cache.bump(CacheTag.Settings);
    return toZone(row, 'bn');
  }

  async updateZone(id: string, body: ZoneUpdate): Promise<ZoneDto> {
    this.audit.setBefore(toZone(await this.loadZone(id), 'bn'));
    const row = await this.prisma.deliveryZone.update({ where: { id }, data: body });
    await this.cache.bump(CacheTag.Settings);
    return toZone(row, 'bn');
  }

  /** Saved addresses keep pointing at a removed zone; checkout refuses it from then on. */
  async removeZone(id: string): Promise<void> {
    this.audit.setBefore(toZone(await this.loadZone(id), 'bn'));
    await this.prisma.deliveryZone.update({
      where: { id },
      data: { deletedAt: new Date(), isActive: false },
    });
    await this.cache.bump(CacheTag.Settings);
  }

  async reorderZones(ids: string[]): Promise<void> {
    this.audit.setOrder(ids);
    const members = await this.prisma.db.deliveryZone.findMany({ select: { id: true } });
    assertSameMembers(
      members.map((row) => row.id),
      ids,
    );
    await this.prisma.$transaction(
      ids.map((id, sortOrder) =>
        this.prisma.deliveryZone.update({ where: { id }, data: { sortOrder } }),
      ),
    );
    await this.cache.bump(CacheTag.Settings);
  }

  async riders(): Promise<RiderDto[]> {
    const rows = await this.prisma.db.rider.findMany({
      include: RIDER_INCLUDE,
      orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
    });
    return rows.map(toRider);
  }

  private async loadRider(id: string): Promise<Rider & { user: { id: string } | null }> {
    const row = await this.prisma.db.rider.findUnique({ where: { id }, include: RIDER_INCLUDE });
    if (!row) throw new AppError(ErrorCode.NOT_FOUND, 'Rider not found', HttpStatus.NOT_FOUND);
    return row;
  }

  async createRider(body: RiderCreate): Promise<RiderDto> {
    return toRider(
      await this.prisma.rider.create({
        data: { ...body, phone: body.phone ?? null },
        include: RIDER_INCLUDE,
      }),
    );
  }

  async updateRider(id: string, body: RiderUpdate): Promise<RiderDto> {
    this.audit.setBefore(toRider(await this.loadRider(id)));
    return toRider(
      await this.prisma.rider.update({ where: { id }, data: body, include: RIDER_INCLUDE }),
    );
  }

  /** Refused while a staff account is linked: deactivate or relink the account first. */
  async removeRider(id: string): Promise<void> {
    const before = await this.loadRider(id);
    this.audit.setBefore(toRider(before));
    if (before.user) {
      throw new AppError(
        ErrorCode.CONFLICT,
        'Unlink the rider’s staff account first',
        HttpStatus.CONFLICT,
      );
    }
    await this.prisma.rider.update({
      where: { id },
      data: { deletedAt: new Date(), isActive: false },
    });
  }
}
