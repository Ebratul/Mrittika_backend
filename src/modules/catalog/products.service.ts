import { HttpStatus, Injectable } from '@nestjs/common';

import { CacheTag, productTag } from '../../common/cache/cache-tags.js';
import { CacheVersionService } from '../../common/cache/cache-version.service.js';
import type { DalaPersons } from '../../common/dala.js';
import { Paginated } from '../../common/dto/paginated.js';
import { AppError } from '../../common/errors/app-error.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import { assertSameMembers } from '../../common/reorder.js';
import { slugify, slugSource, uniqueSlug } from '../../common/slug/slug.js';
import {
  Prisma,
  type ProductImage,
  ProductKind,
  type StockStatus,
} from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditContext } from '../audit/audit-context.js';
import { MediaService, type UploadedImage } from '../media/media.service.js';
import type { AdminProduct } from './admin-catalog.schemas.js';
import { defaultVariantLabels, type UrlsFor } from './catalog.mappers.js';
import type {
  AdminProductListQuery,
  BulkPriceBody,
  BulkPriceRow,
  ProductCreate,
  ProductUpdate,
} from './catalog.schemas.js';
import { adjustPrice, money, priceFromOf } from './price.js';

type Tx = Prisma.TransactionClient;

const ADMIN_INCLUDE = {
  variants: { where: { deletedAt: null }, orderBy: { persons: 'asc' } },
  components: { orderBy: { sortOrder: 'asc' } },
  images: { where: { deletedAt: null }, orderBy: { sortOrder: 'asc' } },
} as const satisfies Prisma.ProductInclude;

type AdminRow = Prisma.ProductGetPayload<{ include: typeof ADMIN_INCLUDE }>;

function notFound(what = 'Product'): AppError {
  return new AppError(ErrorCode.NOT_FOUND, `${what} not found`, HttpStatus.NOT_FOUND);
}

function unprocessable(message: string): AppError {
  return new AppError(ErrorCode.UNPROCESSABLE, message, HttpStatus.UNPROCESSABLE_ENTITY);
}

function toAdmin(row: AdminRow, urls: UrlsFor): AdminProduct {
  return {
    id: row.id,
    slug: row.slug,
    categoryId: row.categoryId,
    kind: row.kind,
    nameBn: row.nameBn,
    nameEn: row.nameEn,
    descriptionBn: row.descriptionBn,
    descriptionEn: row.descriptionEn,
    basePrice: money(row.basePrice),
    compareAtPrice: money(row.compareAtPrice),
    priceFrom: money(row.priceFrom),
    stockStatus: row.stockStatus,
    isHot: row.isHot,
    isFeatured: row.isFeatured,
    isActive: row.isActive,
    sortOrder: row.sortOrder,
    minLeadHours: row.minLeadHours,
    variants: row.variants.map((variant) => ({
      id: variant.id,
      persons: variant.persons,
      labelBn: variant.labelBn,
      labelEn: variant.labelEn,
      price: variant.price.toFixed(2),
      sku: variant.sku,
      isActive: variant.isActive,
    })),
    components: row.components.map((component) => ({
      id: component.id,
      nameBn: component.nameBn,
      nameEn: component.nameEn,
      quantityText: component.quantityText,
    })),
    images: row.images.map((image) => toAdminImage(image, urls)),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toAdminImage(image: ProductImage, urls: UrlsFor): AdminProduct['images'][number] {
  return {
    id: image.id,
    storageKey: image.storageKey,
    alt: image.alt,
    sortOrder: image.sortOrder,
    width: image.width,
    height: image.height,
    ...urls(image.storageKey, image.width),
  };
}

/** Dalas are priced by variant, items and combos by basePrice; never both. */
function assertPricing(
  kind: ProductKind,
  basePrice: string | null | undefined,
  variantCount: number,
): void {
  if (kind === ProductKind.DALA) {
    if (variantCount === 0) throw unprocessable('A dala needs at least one person-count variant');
    if (basePrice) throw unprocessable('A dala is priced by its variants, not basePrice');
    return;
  }
  if (!basePrice) throw unprocessable('Items and combos need basePrice');
  if (variantCount > 0) throw unprocessable('Only dalas have person-count variants');
}

@Injectable()
export class ProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditContext,
    private readonly cache: CacheVersionService,
    private readonly media: MediaService,
  ) {}

  private readonly urls: UrlsFor = (key, width) => this.media.urls(key, width);

  async list(query: AdminProductListQuery): Promise<Paginated<AdminProduct>> {
    const where: Prisma.ProductWhereInput = {
      categoryId: query.categoryId,
      kind: query.kind,
      isActive: query.isActive,
      stockStatus: query.stockStatus,
      ...(query.q && {
        OR: [
          { nameBn: { contains: query.q, mode: 'insensitive' } },
          { nameEn: { contains: query.q, mode: 'insensitive' } },
          { slug: { contains: query.q.toLowerCase() } },
        ],
      }),
    };
    const [rows, total] = await Promise.all([
      this.prisma.db.product.findMany({
        where,
        include: ADMIN_INCLUDE,
        orderBy: [{ categoryId: 'asc' }, { sortOrder: 'asc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.db.product.count({ where }),
    ]);
    return new Paginated(
      rows.map((row) => toAdmin(row, this.urls)),
      total,
      query.page,
      query.pageSize,
    );
  }

  async get(id: string): Promise<AdminProduct> {
    return toAdmin(await this.load(id), this.urls);
  }

  private async load(id: string): Promise<AdminRow> {
    const row = await this.prisma.db.product.findUnique({ where: { id }, include: ADMIN_INCLUDE });
    if (!row) throw notFound();
    return row;
  }

  private slugTaken(exceptId?: string) {
    return async (slug: string) =>
      (await this.prisma.product.count({
        where: { slug, ...(exceptId && { id: { not: exceptId } }) },
      })) > 0;
  }

  private async assertCategory(categoryId: string): Promise<void> {
    if (
      !(await this.prisma.db.category.findUnique({
        where: { id: categoryId },
        select: { id: true },
      }))
    ) {
      throw unprocessable('Category not found');
    }
  }

  /**
   * Makes the product's live variants exactly `wanted`: matching person counts are updated, new ones created
   * (reviving a removed row for the same count, which the unique index keeps), the rest soft-deleted so
   * order lines keep their link.
   */
  private async syncVariants(
    tx: Tx,
    productId: string,
    slug: string,
    wanted: NonNullable<ProductCreate['variants']>,
  ): Promise<void> {
    const existing = await tx.productVariant.findMany({ where: { productId } });
    const byPersons = new Map(existing.map((variant) => [variant.persons, variant]));
    const now = new Date();
    for (const [index, variant] of wanted.entries()) {
      // Fields left out keep their stored value: SKUs identify variants on orders and stock.
      const current = byPersons.get(variant.persons);
      const fallback = current ?? {
        ...defaultVariantLabels(variant.persons),
        sku: `${slug.toUpperCase()}-${String(variant.persons)}`,
      };
      const data = {
        labelBn: variant.labelBn ?? fallback.labelBn,
        labelEn: variant.labelEn !== undefined ? variant.labelEn : fallback.labelEn,
        price: variant.price,
        sku: variant.sku ?? fallback.sku,
        isActive: variant.isActive ?? true,
        sortOrder: index,
        deletedAt: null,
      };
      if (current) await tx.productVariant.update({ where: { id: current.id }, data });
      else
        await tx.productVariant.create({ data: { ...data, productId, persons: variant.persons } });
    }
    const keep = new Set(wanted.map((variant) => variant.persons));
    await tx.productVariant.updateMany({
      where: { productId, deletedAt: null, persons: { notIn: [...keep] } },
      data: { deletedAt: now, isActive: false },
    });
  }

  private async refreshPriceFrom(tx: Tx, productId: string): Promise<void> {
    const product = await tx.product.findUniqueOrThrow({
      where: { id: productId },
      include: { variants: { where: { deletedAt: null } } },
    });
    await tx.product.update({
      where: { id: productId },
      data: { priceFrom: priceFromOf(product.kind, product.basePrice, product.variants) },
    });
  }

  async create(body: ProductCreate): Promise<AdminProduct> {
    assertPricing(body.kind, body.basePrice, body.variants?.length ?? 0);
    await this.assertCategory(body.categoryId);
    const slug =
      body.slug ??
      (await uniqueSlug(slugify(slugSource(body.nameBn, body.nameEn)), this.slugTaken()));
    const last = await this.prisma.db.product.aggregate({
      where: { categoryId: body.categoryId },
      _max: { sortOrder: true },
    });
    const id = await this.prisma.$transaction(async (tx) => {
      const product = await tx.product.create({
        data: {
          categoryId: body.categoryId,
          kind: body.kind,
          slug,
          nameBn: body.nameBn,
          nameEn: body.nameEn ?? null,
          descriptionBn: body.descriptionBn ?? null,
          descriptionEn: body.descriptionEn ?? null,
          basePrice: body.basePrice ?? null,
          compareAtPrice: body.compareAtPrice ?? null,
          stockStatus: body.stockStatus,
          isHot: body.isHot,
          isFeatured: body.isFeatured,
          isActive: body.isActive,
          minLeadHours: body.minLeadHours ?? null,
          sortOrder: (last._max.sortOrder ?? -1) + 1,
          components: {
            create: (body.components ?? []).map((component, sortOrder) => ({
              ...component,
              sortOrder,
            })),
          },
        },
      });
      await this.syncVariants(tx, product.id, slug, body.variants ?? []);
      await this.refreshPriceFrom(tx, product.id);
      return product.id;
    });
    await this.cache.bump(CacheTag.Products, CacheTag.Categories);
    return this.get(id);
  }

  async update(id: string, body: ProductUpdate): Promise<AdminProduct> {
    const before = await this.load(id);
    this.audit.setBefore(toAdmin(before, this.urls));
    const kind = body.kind ?? before.kind;
    const basePrice = body.basePrice !== undefined ? body.basePrice : money(before.basePrice);
    const variantCount = body.variants ? body.variants.length : before.variants.length;
    assertPricing(kind, basePrice, variantCount);
    if (body.categoryId) await this.assertCategory(body.categoryId);
    const nameBn = body.nameBn ?? before.nameBn;
    const nameEn = body.nameEn !== undefined ? body.nameEn : before.nameEn;
    const slug =
      body.slug ??
      (body.regenerateSlug
        ? await uniqueSlug(slugify(slugSource(nameBn, nameEn)), this.slugTaken(id))
        : before.slug);

    await this.prisma.$transaction(async (tx) => {
      await tx.product.update({
        where: { id },
        data: {
          categoryId: body.categoryId,
          kind: body.kind,
          slug,
          nameBn: body.nameBn,
          nameEn: body.nameEn,
          descriptionBn: body.descriptionBn,
          descriptionEn: body.descriptionEn,
          basePrice: body.basePrice,
          compareAtPrice: body.compareAtPrice,
          stockStatus: body.stockStatus,
          isHot: body.isHot,
          isFeatured: body.isFeatured,
          isActive: body.isActive,
          minLeadHours: body.minLeadHours,
        },
      });
      if (body.variants) await this.syncVariants(tx, id, slug, body.variants);
      if (body.components) {
        await tx.dalaComponent.deleteMany({ where: { productId: id } });
        await tx.dalaComponent.createMany({
          data: body.components.map((component, sortOrder) => ({
            ...component,
            productId: id,
            sortOrder,
          })),
        });
      }
      await this.refreshPriceFrom(tx, id);
    });
    await this.cache.bump(
      CacheTag.Products,
      CacheTag.Categories,
      productTag(before.slug),
      productTag(slug),
    );
    return this.get(id);
  }

  async remove(id: string): Promise<void> {
    const before = await this.load(id);
    this.audit.setBefore(toAdmin(before, this.urls));
    await this.prisma.product.update({
      where: { id },
      data: { deletedAt: new Date(), isActive: false },
    });
    await this.cache.bump(CacheTag.Products, CacheTag.Categories, productTag(before.slug));
  }

  /** An inactive copy without images (assets belong to one product), named so it is easy to find. */
  async duplicate(id: string): Promise<AdminProduct> {
    const source = await this.load(id);
    const slug = await uniqueSlug(`${source.slug.slice(0, 74)}-copy`, this.slugTaken());
    const copy = await this.create({
      categoryId: source.categoryId,
      kind: source.kind,
      nameBn: `${source.nameBn} (কপি)`,
      nameEn: source.nameEn ? `${source.nameEn} (copy)` : null,
      descriptionBn: source.descriptionBn,
      descriptionEn: source.descriptionEn,
      basePrice: money(source.basePrice),
      compareAtPrice: money(source.compareAtPrice),
      stockStatus: source.stockStatus,
      isHot: source.isHot,
      isFeatured: false,
      isActive: false,
      minLeadHours: source.minLeadHours,
      slug,
      variants: source.variants.map((variant) => ({
        persons: variant.persons as DalaPersons,
        labelBn: variant.labelBn,
        labelEn: variant.labelEn,
        price: variant.price.toFixed(2),
        isActive: variant.isActive,
      })),
      components: source.components.map((component) => ({
        nameBn: component.nameBn,
        nameEn: component.nameEn,
        quantityText: component.quantityText,
      })),
    });
    this.audit.setEntityId(copy.id);
    return copy;
  }

  async setStockStatus(id: string, stockStatus: StockStatus): Promise<AdminProduct> {
    const before = await this.load(id);
    this.audit.setBefore({ stockStatus: before.stockStatus });
    await this.prisma.product.update({ where: { id }, data: { stockStatus } });
    await this.cache.bump(CacheTag.Products, productTag(before.slug));
    return this.get(id);
  }

  async reorder(categoryId: string, ids: string[]): Promise<void> {
    this.audit.setOrder(ids, categoryId);
    const members = await this.prisma.db.product.findMany({
      where: { categoryId },
      select: { id: true },
    });
    assertSameMembers(
      members.map((row) => row.id),
      ids,
    );
    await this.prisma.$transaction(
      ids.map((id, sortOrder) =>
        this.prisma.product.update({ where: { id }, data: { sortOrder } }),
      ),
    );
    await this.cache.bump(CacheTag.Products);
  }

  // ─── Bulk price ─────────────────────────────────────────────────────────────────────────────────

  private async bulkRows(
    body: BulkPriceBody,
  ): Promise<{ rows: BulkPriceRow[]; productIds: string[]; slugs: string[] }> {
    const products = await this.prisma.db.product.findMany({
      where: {
        id: body.scope.productIds ? { in: body.scope.productIds } : undefined,
        categoryId: body.scope.categoryId,
        kind: body.scope.kind,
      },
      include: { variants: { where: { deletedAt: null }, orderBy: { persons: 'asc' } } },
      orderBy: [{ categoryId: 'asc' }, { sortOrder: 'asc' }],
    });
    const rows: BulkPriceRow[] = [];
    for (const product of products) {
      if (product.kind === ProductKind.DALA) {
        for (const variant of product.variants) {
          rows.push({
            productId: product.id,
            productName: product.nameBn,
            variantId: variant.id,
            persons: variant.persons,
            oldPrice: variant.price.toFixed(2),
            newPrice: adjustPrice(variant.price, body.mode, body.value, body.roundTo).toFixed(2),
          });
        }
      } else if (product.basePrice) {
        rows.push({
          productId: product.id,
          productName: product.nameBn,
          variantId: null,
          persons: null,
          oldPrice: product.basePrice.toFixed(2),
          newPrice: adjustPrice(product.basePrice, body.mode, body.value, body.roundTo).toFixed(2),
        });
      }
    }
    return { rows, productIds: products.map((p) => p.id), slugs: products.map((p) => p.slug) };
  }

  preview(body: BulkPriceBody): Promise<BulkPriceRow[]> {
    return this.bulkRows(body).then((result) => result.rows);
  }

  /** Applies exactly what preview shows, in one transaction, and keeps priceFrom in step. */
  async apply(body: BulkPriceBody): Promise<BulkPriceRow[]> {
    const { rows, productIds, slugs } = await this.bulkRows(body);
    // One statement per price plus two per product: a whole-kind change outlasts the 5 s default.
    await this.prisma.$transaction(
      async (tx) => {
        for (const row of rows) {
          if (row.variantId)
            await tx.productVariant.update({
              where: { id: row.variantId },
              data: { price: row.newPrice },
            });
          else
            await tx.product.update({
              where: { id: row.productId },
              data: { basePrice: row.newPrice },
            });
        }
        for (const productId of productIds) await this.refreshPriceFrom(tx, productId);
      },
      { timeout: 60_000 },
    );
    this.audit.setEntityId(
      body.scope.categoryId ??
        body.scope.productIds?.join(',').slice(0, 64) ??
        String(body.scope.kind),
    );
    this.audit.setAfter({ ...body, changed: rows.length, rows });
    await this.cache.bump(CacheTag.Products, ...slugs.map(productTag));
    return rows;
  }

  // ─── Images ─────────────────────────────────────────────────────────────────────────────────────

  async addImage(
    productId: string,
    file: UploadedImage | undefined,
    alt: string | null | undefined,
  ): Promise<AdminProduct['images'][number]> {
    const product = await this.load(productId);
    const stored = await this.media.store(file, 'products', productId);
    const image = await this.media.saveOrDiscard(stored, () =>
      this.prisma.productImage.create({
        data: { productId, ...stored, alt: alt ?? null, sortOrder: product.images.length },
      }),
    );
    this.audit.setEntityId(image.id);
    await this.cache.bump(CacheTag.Products, productTag(product.slug));
    return toAdminImage(image, this.urls);
  }

  private async loadImage(
    productId: string,
    imageId: string,
  ): Promise<ProductImage & { product: { slug: string } }> {
    const image = await this.prisma.db.productImage.findFirst({
      where: { id: imageId, productId },
      include: { product: { select: { slug: true } } },
    });
    if (!image) throw notFound('Image');
    return image;
  }

  async updateImage(
    productId: string,
    imageId: string,
    alt: string | null | undefined,
  ): Promise<AdminProduct['images'][number]> {
    const before = await this.loadImage(productId, imageId);
    this.audit.setBefore(toAdminImage(before, this.urls));
    this.audit.setEntityId(imageId);
    const image = await this.prisma.productImage.update({
      where: { id: imageId },
      data: { alt: alt ?? null },
    });
    await this.cache.bump(CacheTag.Products, productTag(before.product.slug));
    return toAdminImage(image, this.urls);
  }

  async removeImage(productId: string, imageId: string): Promise<void> {
    const image = await this.loadImage(productId, imageId);
    this.audit.setBefore(toAdminImage(image, this.urls));
    this.audit.setEntityId(imageId);
    await this.prisma.productImage.delete({ where: { id: imageId } });
    await this.media.remove(image.storageKey);
    await this.cache.bump(CacheTag.Products, productTag(image.product.slug));
  }

  async reorderImages(productId: string, ids: string[]): Promise<void> {
    this.audit.setOrder(ids, productId);
    const product = await this.load(productId);
    assertSameMembers(
      product.images.map((image) => image.id),
      ids,
    );
    await this.prisma.$transaction(
      ids.map((id, sortOrder) =>
        this.prisma.productImage.update({ where: { id }, data: { sortOrder } }),
      ),
    );
    await this.cache.bump(CacheTag.Products, productTag(product.slug));
  }
}
