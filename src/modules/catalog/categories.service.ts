import { HttpStatus, Injectable } from '@nestjs/common';

import { CacheTag } from '../../common/cache/cache-tags.js';
import { CacheVersionService } from '../../common/cache/cache-version.service.js';
import { AppError } from '../../common/errors/app-error.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import { assertSameMembers } from '../../common/reorder.js';
import { slugify, slugSource, uniqueSlug } from '../../common/slug/slug.js';
import type { Category } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditContext } from '../audit/audit-context.js';
import type { AdminCategory } from './admin-catalog.schemas.js';
import type { CategoryUpdate, CategoryWrite } from './catalog.schemas.js';

function notFound(): AppError {
  return new AppError(ErrorCode.NOT_FOUND, 'Category not found', HttpStatus.NOT_FOUND);
}

function toAdmin(row: Category & { _count: { products: number } }): AdminCategory {
  return {
    id: row.id,
    slug: row.slug,
    type: row.type,
    nameBn: row.nameBn,
    nameEn: row.nameEn,
    iconUrl: row.iconUrl,
    imageUrl: row.imageUrl,
    parentId: row.parentId,
    sortOrder: row.sortOrder,
    isActive: row.isActive,
    productCount: row._count.products,
  };
}

const COUNT = { _count: { select: { products: { where: { deletedAt: null } } } } } as const;

@Injectable()
export class CategoriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditContext,
    private readonly cache: CacheVersionService,
  ) {}

  async list(): Promise<AdminCategory[]> {
    const rows = await this.prisma.db.category.findMany({
      orderBy: [{ parentId: { sort: 'asc', nulls: 'first' } }, { sortOrder: 'asc' }],
      include: COUNT,
    });
    return rows.map(toAdmin);
  }

  async get(id: string): Promise<AdminCategory> {
    const row = await this.prisma.db.category.findUnique({ where: { id }, include: COUNT });
    if (!row) throw notFound();
    return toAdmin(row);
  }

  private slugTaken(exceptId?: string) {
    // Removed categories keep their slug (unique index), so the bare client checks them too.
    return async (slug: string) =>
      (await this.prisma.category.count({
        where: { slug, ...(exceptId && { id: { not: exceptId } }) },
      })) > 0;
  }

  /** Two levels only: a parent must itself be top-level, and never the category itself. */
  private async assertParent(parentId: string | null | undefined, selfId?: string): Promise<void> {
    if (!parentId) return;
    if (parentId === selfId) {
      throw new AppError(
        ErrorCode.UNPROCESSABLE,
        'A category cannot be its own parent',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }
    const parent = await this.prisma.db.category.findUnique({
      where: { id: parentId },
      select: { parentId: true },
    });
    if (!parent)
      throw new AppError(
        ErrorCode.UNPROCESSABLE,
        'Parent category not found',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    if (parent.parentId) {
      throw new AppError(
        ErrorCode.UNPROCESSABLE,
        'Categories have at most two levels',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }
    if (selfId && (await this.prisma.db.category.count({ where: { parentId: selfId } })) > 0) {
      throw new AppError(
        ErrorCode.UNPROCESSABLE,
        'A category with sub-categories stays top-level',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }
  }

  async create(body: CategoryWrite): Promise<AdminCategory> {
    await this.assertParent(body.parentId);
    const slug =
      body.slug ??
      (await uniqueSlug(slugify(slugSource(body.nameBn, body.nameEn)), this.slugTaken()));
    const last = await this.prisma.db.category.aggregate({
      where: { parentId: body.parentId ?? null },
      _max: { sortOrder: true },
    });
    const row = await this.prisma.category.create({
      data: {
        nameBn: body.nameBn,
        nameEn: body.nameEn ?? null,
        type: body.type,
        slug,
        iconUrl: body.iconUrl ?? null,
        imageUrl: body.imageUrl ?? null,
        parentId: body.parentId ?? null,
        isActive: body.isActive ?? true,
        sortOrder: (last._max.sortOrder ?? -1) + 1,
      },
      include: COUNT,
    });
    await this.cache.bump(CacheTag.Categories);
    return toAdmin(row);
  }

  async update(id: string, body: CategoryUpdate): Promise<AdminCategory> {
    const before = await this.get(id);
    this.audit.setBefore(before);
    if (body.parentId !== undefined) await this.assertParent(body.parentId, id);
    const nameBn = body.nameBn ?? before.nameBn;
    const nameEn = body.nameEn !== undefined ? body.nameEn : before.nameEn;
    const slug =
      body.slug ??
      (body.regenerateSlug
        ? await uniqueSlug(slugify(slugSource(nameBn, nameEn)), this.slugTaken(id))
        : undefined);
    const row = await this.prisma.category.update({
      where: { id },
      data: {
        nameBn: body.nameBn,
        nameEn: body.nameEn,
        type: body.type,
        slug,
        iconUrl: body.iconUrl,
        imageUrl: body.imageUrl,
        parentId: body.parentId,
        isActive: body.isActive,
      },
      include: COUNT,
    });
    await this.cache.bump(CacheTag.Categories, CacheTag.Products);
    return toAdmin(row);
  }

  /** Refused while products or sub-categories still use it, so nothing is orphaned. */
  async remove(id: string): Promise<void> {
    const before = await this.get(id);
    this.audit.setBefore(before);
    const children = await this.prisma.db.category.count({ where: { parentId: id } });
    if (before.productCount > 0 || children > 0) {
      throw new AppError(
        ErrorCode.CONFLICT,
        'Move or remove its products and sub-categories first',
        HttpStatus.CONFLICT,
      );
    }
    await this.prisma.category.update({
      where: { id },
      data: { deletedAt: new Date(), isActive: false },
    });
    await this.cache.bump(CacheTag.Categories);
  }

  async reorder(parentId: string | null, ids: string[]): Promise<AdminCategory[]> {
    this.audit.setOrder(ids, parentId);
    const siblings = await this.prisma.db.category.findMany({
      where: { parentId },
      select: { id: true },
    });
    assertSameMembers(
      siblings.map((row) => row.id),
      ids,
    );
    await this.prisma.$transaction(
      ids.map((id, sortOrder) =>
        this.prisma.category.update({ where: { id }, data: { sortOrder } }),
      ),
    );
    await this.cache.bump(CacheTag.Categories);
    return this.list();
  }
}
