import { HttpStatus, Injectable } from '@nestjs/common';

import { Paginated } from '../../common/dto/paginated.js';
import { AppError } from '../../common/errors/app-error.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import { type Locale, pick, pickOptional } from '../../common/i18n/locale.js';
import { Prisma, StockStatus } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { MediaService } from '../media/media.service.js';
import {
  CARD_INCLUDE,
  type CardRow,
  toCard,
  toImage,
  toVariant,
  type UrlsFor,
} from './catalog.mappers.js';
import type {
  CategoryNode,
  ProductCard,
  ProductDetail,
  ProductListQuery,
} from './catalog.schemas.js';

const SEARCH_LIMIT = 200;
const RELATED_COUNT = 4;

// A sub-category is only as visible as its parent: hiding "Dala" hides everything under it.
const LIVE_CATEGORY: Prisma.CategoryWhereInput = {
  isActive: true,
  deletedAt: null,
  OR: [{ parentId: null }, { parent: { isActive: true, deletedAt: null } }],
};

function notFound(): AppError {
  return new AppError(ErrorCode.NOT_FOUND, 'Product not found', HttpStatus.NOT_FOUND);
}

function orderFor(sort: ProductListQuery['sort']): Prisma.ProductOrderByWithRelationInput[] {
  switch (sort) {
    case 'price_asc':
      return [{ priceFrom: { sort: 'asc', nulls: 'last' } }, { sortOrder: 'asc' }];
    case 'price_desc':
      return [{ priceFrom: { sort: 'desc', nulls: 'last' } }, { sortOrder: 'asc' }];
    case 'newest':
      return [{ createdAt: 'desc' }];
    case 'popular':
      return [{ orderItems: { _count: 'desc' } }, { sortOrder: 'asc' }];
    case 'default':
      return [{ isFeatured: 'desc' }, { sortOrder: 'asc' }, { createdAt: 'asc' }];
  }
}

@Injectable()
export class CatalogPublicService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly media: MediaService,
  ) {}

  private readonly urls: UrlsFor = (key, width) => this.media.urls(key, width);

  async categories(locale: Locale): Promise<CategoryNode[]> {
    const rows = await this.prisma.db.category.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      include: { _count: { select: { products: { where: { isActive: true, deletedAt: null } } } } },
    });
    const nodes = new Map<string, CategoryNode>(
      rows.map((row) => [
        row.id,
        {
          id: row.id,
          slug: row.slug,
          type: row.type,
          nameBn: row.nameBn,
          nameEn: row.nameEn,
          name: pick(locale, row.nameBn, row.nameEn),
          iconUrl: row.iconUrl,
          imageUrl: row.imageUrl,
          productCount: row._count.products,
          children: [],
        },
      ]),
    );
    const roots: CategoryNode[] = [];
    for (const row of rows) {
      const node = nodes.get(row.id);
      if (!node) continue;
      const parent = row.parentId ? nodes.get(row.parentId) : undefined;
      if (row.parentId && !parent) continue;
      if (parent) {
        parent.children.push(node);
        parent.productCount += node.productCount;
      } else {
        roots.push(node);
      }
    }
    return roots;
  }

  /** Product ids matching `q` by trigram similarity or substring, best first. */
  private async search(q: string): Promise<Map<string, number>> {
    const like = `%${q.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
    const rows = await this.prisma.$queryRaw<{ id: string; score: number }[]>`
      SELECT p.id, GREATEST(
        similarity(p."nameBn", ${q}), similarity(COALESCE(p."nameEn", ''), ${q}),
        CASE WHEN p."nameBn" ILIKE ${like} OR p."nameEn" ILIKE ${like} THEN 1 ELSE 0 END
      )::float AS score
      FROM "Product" p
      WHERE p."deletedAt" IS NULL AND p."isActive"
        AND (p."nameBn" ILIKE ${like} OR p."nameEn" ILIKE ${like} OR p."nameBn" % ${q} OR p."nameEn" % ${q})
      ORDER BY score DESC, p."sortOrder" ASC
      LIMIT ${SEARCH_LIMIT}`;
    return new Map(rows.map((row) => [row.id, row.score]));
  }

  async products(query: ProductListQuery): Promise<Paginated<ProductCard>> {
    const scores = query.q ? await this.search(query.q) : null;
    const where: Prisma.ProductWhereInput = {
      isActive: true,
      kind: query.kind,
      isHot: query.isHot,
      isFeatured: query.isFeatured,
      category: query.category
        ? {
            AND: [
              LIVE_CATEGORY,
              { OR: [{ slug: query.category }, { parent: { slug: query.category } }] },
            ],
          }
        : LIVE_CATEGORY,
      ...(query.persons !== undefined && {
        variants: { some: { persons: query.persons, isActive: true, deletedAt: null } },
      }),
      ...((query.priceMin ?? query.priceMax) !== undefined && {
        priceFrom: { gte: query.priceMin, lte: query.priceMax },
      }),
      ...(query.inStock !== undefined && {
        stockStatus: query.inStock ? { not: StockStatus.OUT_OF_STOCK } : StockStatus.OUT_OF_STOCK,
      }),
      ...(scores && { id: { in: [...scores.keys()] } }),
    };
    const skip = (query.page - 1) * query.pageSize;

    // Search relevance is computed in SQL, so with q and the default order the page is cut here.
    if (scores && query.sort === 'default') {
      const rows = await this.prisma.db.product.findMany({ where, include: CARD_INCLUDE });
      rows.sort(
        (a, b) => (scores.get(b.id) ?? 0) - (scores.get(a.id) ?? 0) || a.sortOrder - b.sortOrder,
      );
      const page = rows.slice(skip, skip + query.pageSize);
      return new Paginated(
        page.map((row) => toCard(row, query.locale, this.urls)),
        rows.length,
        query.page,
        query.pageSize,
      );
    }
    const [rows, total] = await Promise.all([
      this.prisma.db.product.findMany({
        where,
        include: CARD_INCLUDE,
        orderBy: orderFor(query.sort),
        skip,
        take: query.pageSize,
      }),
      this.prisma.db.product.count({ where }),
    ]);
    return new Paginated(
      rows.map((row) => toCard(row, query.locale, this.urls)),
      total,
      query.page,
      query.pageSize,
    );
  }

  async product(slug: string, locale: Locale): Promise<ProductDetail> {
    const row = await this.prisma.db.product.findFirst({
      where: { slug, isActive: true, category: LIVE_CATEGORY },
      include: {
        ...CARD_INCLUDE,
        images: { where: { deletedAt: null }, orderBy: { sortOrder: 'asc' } },
        components: { orderBy: { sortOrder: 'asc' } },
      },
    });
    if (!row) throw notFound();
    const related: CardRow[] = await this.prisma.db.product.findMany({
      where: { categoryId: row.categoryId, isActive: true, id: { not: row.id } },
      include: CARD_INCLUDE,
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      take: RELATED_COUNT,
    });
    return {
      ...toCard(row, locale, this.urls),
      descriptionBn: row.descriptionBn,
      descriptionEn: row.descriptionEn,
      description: pickOptional(locale, row.descriptionBn, row.descriptionEn),
      basePrice: row.basePrice?.toFixed(2) ?? null,
      minLeadHours: row.minLeadHours,
      images: row.images.map((image) => toImage(image, this.urls)),
      variants: row.variants.map((variant) => toVariant(variant, locale)),
      components: row.components.map((component) => ({
        nameBn: component.nameBn,
        nameEn: component.nameEn,
        name: pick(locale, component.nameBn, component.nameEn),
        quantityText: component.quantityText,
      })),
      related: related.map((card) => toCard(card, locale, this.urls)),
    };
  }
}
