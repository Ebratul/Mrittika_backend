import { HttpStatus, Injectable } from '@nestjs/common';

import { CacheTag } from '../../common/cache/cache-tags.js';
import { CacheVersionService } from '../../common/cache/cache-version.service.js';
import { AppError } from '../../common/errors/app-error.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import { type Locale, pick, pickOptional } from '../../common/i18n/locale.js';
import { assertSameMembers } from '../../common/reorder.js';
import { slugify, slugSource, uniqueSlug } from '../../common/slug/slug.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditContext } from '../audit/audit-context.js';
import type {
  ProgramMenuDto,
  ProgramMenuUpdate,
  ProgramMenuWrite,
  SetMenuDto,
  SetMenuUpdate,
  SetMenuWrite,
} from './menu.interface.js';

const ITEMS = { items: { orderBy: { sortOrder: 'asc' } } } as const;
type ProgramRow = Prisma.ProgramMenuGetPayload<{ include: typeof ITEMS }>;
type SetRow = Prisma.SetMenuGetPayload<{ include: typeof ITEMS }>;

function notFound(): AppError {
  return new AppError(ErrorCode.NOT_FOUND, 'Menu not found', HttpStatus.NOT_FOUND);
}

function items(
  rows: readonly { id: string; nameBn: string; nameEn: string | null; sortOrder: number }[],
  locale: Locale,
): ProgramMenuDto['items'] {
  return rows.map((item) => ({
    id: item.id,
    nameBn: item.nameBn,
    nameEn: item.nameEn,
    name: pick(locale, item.nameBn, item.nameEn),
    sortOrder: item.sortOrder,
  }));
}

function toProgram(row: ProgramRow, locale: Locale): ProgramMenuDto {
  return {
    id: row.id,
    tier: row.tier,
    nameBn: row.nameBn,
    nameEn: row.nameEn,
    name: pick(locale, row.nameBn, row.nameEn),
    descriptionBn: row.descriptionBn,
    descriptionEn: row.descriptionEn,
    description: pickOptional(locale, row.descriptionBn, row.descriptionEn),
    perHeadPrice: row.perHeadPrice.toFixed(2),
    minGuests: row.minGuests,
    isActive: row.isActive,
    sortOrder: row.sortOrder,
    items: items(row.items, locale),
  };
}

function toSet(row: SetRow, locale: Locale): SetMenuDto {
  return {
    id: row.id,
    slug: row.slug,
    nameBn: row.nameBn,
    nameEn: row.nameEn,
    name: pick(locale, row.nameBn, row.nameEn),
    descriptionBn: row.descriptionBn,
    descriptionEn: row.descriptionEn,
    description: pickOptional(locale, row.descriptionBn, row.descriptionEn),
    pricePerPerson: row.pricePerPerson.toFixed(2),
    minQty: row.minQty,
    imageUrl: row.imageUrl,
    isActive: row.isActive,
    sortOrder: row.sortOrder,
    items: items(row.items, locale),
  };
}

const TIER_ORDER = { BASIC: 0, STANDARD: 1, PREMIUM: 2 } as const;

@Injectable()
export class MenusService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditContext,
    private readonly cache: CacheVersionService,
  ) {}

  // ─── Program menus ──────────────────────────────────────────────────────────────────────────────

  async programMenus(locale: Locale, includeInactive = false): Promise<ProgramMenuDto[]> {
    const rows = await this.prisma.db.programMenu.findMany({
      where: includeInactive ? {} : { isActive: true },
      include: ITEMS,
    });
    return rows
      .sort((a, b) => TIER_ORDER[a.tier] - TIER_ORDER[b.tier])
      .map((row) => toProgram(row, locale));
  }

  private async loadProgram(id: string): Promise<ProgramRow> {
    const row = await this.prisma.db.programMenu.findUnique({ where: { id }, include: ITEMS });
    if (!row) throw notFound();
    return row;
  }

  async programMenu(id: string): Promise<ProgramMenuDto> {
    return toProgram(await this.loadProgram(id), 'bn');
  }

  /**
   * One menu per tier (ADR 0006): a second menu for a tier is a 409 from the unique index. The index
   * also holds removed menus, so creating a removed tier revives that row with the new content;
   * bookings keep their own price snapshot.
   */
  async createProgram(body: ProgramMenuWrite): Promise<ProgramMenuDto> {
    const { items: list = [], ...fields } = body;
    const items = { create: list.map((item, sortOrder) => ({ ...item, sortOrder })) };
    const removed = await this.prisma.programMenu.findFirst({
      where: { tier: body.tier, deletedAt: { not: null } },
      select: { id: true },
    });
    const row = removed
      ? await this.prisma.$transaction(async (tx) => {
          await tx.programMenuItem.deleteMany({ where: { programMenuId: removed.id } });
          return tx.programMenu.update({
            where: { id: removed.id },
            data: {
              nameEn: null,
              descriptionBn: null,
              descriptionEn: null,
              isActive: true,
              ...fields,
              deletedAt: null,
              items,
            },
            include: ITEMS,
          });
        })
      : await this.prisma.programMenu.create({
          data: { ...fields, sortOrder: TIER_ORDER[body.tier], items },
          include: ITEMS,
        });
    await this.cache.bump(CacheTag.Menus);
    return toProgram(row, 'bn');
  }

  async updateProgram(id: string, body: ProgramMenuUpdate): Promise<ProgramMenuDto> {
    this.audit.setBefore(toProgram(await this.loadProgram(id), 'bn'));
    const { items: list, ...fields } = body;
    const row = await this.prisma.$transaction(async (tx) => {
      if (list) {
        await tx.programMenuItem.deleteMany({ where: { programMenuId: id } });
        await tx.programMenuItem.createMany({
          data: list.map((item, sortOrder) => ({ ...item, programMenuId: id, sortOrder })),
        });
      }
      return tx.programMenu.update({ where: { id }, data: fields, include: ITEMS });
    });
    await this.cache.bump(CacheTag.Menus);
    return toProgram(row, 'bn');
  }

  async removeProgram(id: string): Promise<void> {
    this.audit.setBefore(toProgram(await this.loadProgram(id), 'bn'));
    await this.prisma.programMenu.update({
      where: { id },
      data: { deletedAt: new Date(), isActive: false },
    });
    await this.cache.bump(CacheTag.Menus);
  }

  async reorderProgramItems(id: string, ids: string[]): Promise<ProgramMenuDto> {
    this.audit.setOrder(ids, id);
    const menu = await this.loadProgram(id);
    assertSameMembers(
      menu.items.map((item) => item.id),
      ids,
    );
    await this.prisma.$transaction(
      ids.map((itemId, sortOrder) =>
        this.prisma.programMenuItem.update({ where: { id: itemId }, data: { sortOrder } }),
      ),
    );
    await this.cache.bump(CacheTag.Menus);
    return this.programMenu(id);
  }

  // ─── Set menus ──────────────────────────────────────────────────────────────────────────────────

  async setMenus(locale: Locale, includeInactive = false): Promise<SetMenuDto[]> {
    const rows = await this.prisma.db.setMenu.findMany({
      where: includeInactive ? {} : { isActive: true },
      include: ITEMS,
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    });
    return rows.map((row) => toSet(row, locale));
  }

  async setMenuBySlug(slug: string, locale: Locale): Promise<SetMenuDto> {
    const row = await this.prisma.db.setMenu.findFirst({
      where: { slug, isActive: true },
      include: ITEMS,
    });
    if (!row) throw notFound();
    return toSet(row, locale);
  }

  private async loadSet(id: string): Promise<SetRow> {
    const row = await this.prisma.db.setMenu.findUnique({ where: { id }, include: ITEMS });
    if (!row) throw notFound();
    return row;
  }

  async setMenu(id: string): Promise<SetMenuDto> {
    return toSet(await this.loadSet(id), 'bn');
  }

  private slugTaken(exceptId?: string) {
    return async (slug: string) =>
      (await this.prisma.setMenu.count({
        where: { slug, ...(exceptId && { id: { not: exceptId } }) },
      })) > 0;
  }

  async createSet(body: SetMenuWrite): Promise<SetMenuDto> {
    const { items: list = [], slug: given, ...fields } = body;
    const slug =
      given ?? (await uniqueSlug(slugify(slugSource(body.nameBn, body.nameEn)), this.slugTaken()));
    const last = await this.prisma.db.setMenu.aggregate({ _max: { sortOrder: true } });
    const row = await this.prisma.setMenu.create({
      data: {
        ...fields,
        slug,
        sortOrder: (last._max.sortOrder ?? -1) + 1,
        items: { create: list.map((item, sortOrder) => ({ ...item, sortOrder })) },
      },
      include: ITEMS,
    });
    await this.cache.bump(CacheTag.Menus);
    return toSet(row, 'bn');
  }

  async updateSet(id: string, body: SetMenuUpdate): Promise<SetMenuDto> {
    const before = await this.loadSet(id);
    this.audit.setBefore(toSet(before, 'bn'));
    const { items: list, slug: given, regenerateSlug, ...fields } = body;
    const slug =
      given ??
      (regenerateSlug
        ? await uniqueSlug(
            slugify(
              slugSource(
                body.nameBn ?? before.nameBn,
                body.nameEn !== undefined ? body.nameEn : before.nameEn,
              ),
            ),
            this.slugTaken(id),
          )
        : undefined);
    const row = await this.prisma.$transaction(async (tx) => {
      if (list) {
        await tx.setMenuItem.deleteMany({ where: { setMenuId: id } });
        await tx.setMenuItem.createMany({
          data: list.map((item, sortOrder) => ({ ...item, setMenuId: id, sortOrder })),
        });
      }
      return tx.setMenu.update({ where: { id }, data: { ...fields, slug }, include: ITEMS });
    });
    await this.cache.bump(CacheTag.Menus);
    return toSet(row, 'bn');
  }

  async removeSet(id: string): Promise<void> {
    this.audit.setBefore(toSet(await this.loadSet(id), 'bn'));
    await this.prisma.setMenu.update({
      where: { id },
      data: { deletedAt: new Date(), isActive: false },
    });
    await this.cache.bump(CacheTag.Menus);
  }

  async reorderSets(ids: string[]): Promise<void> {
    this.audit.setOrder(ids);
    const members = await this.prisma.db.setMenu.findMany({ select: { id: true } });
    assertSameMembers(
      members.map((row) => row.id),
      ids,
    );
    await this.prisma.$transaction(
      ids.map((id, sortOrder) =>
        this.prisma.setMenu.update({ where: { id }, data: { sortOrder } }),
      ),
    );
    await this.cache.bump(CacheTag.Menus);
  }

  async reorderSetItems(id: string, ids: string[]): Promise<SetMenuDto> {
    this.audit.setOrder(ids, id);
    const menu = await this.loadSet(id);
    assertSameMembers(
      menu.items.map((item) => item.id),
      ids,
    );
    await this.prisma.$transaction(
      ids.map((itemId, sortOrder) =>
        this.prisma.setMenuItem.update({ where: { id: itemId }, data: { sortOrder } }),
      ),
    );
    await this.cache.bump(CacheTag.Menus);
    return this.setMenu(id);
  }
}
