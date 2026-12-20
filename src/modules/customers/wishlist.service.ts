import { HttpStatus, Injectable } from '@nestjs/common';

import { AppError } from '../../common/errors/app-error.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import type { Locale } from '../../common/i18n/locale.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { ProductCard } from '../catalog/catalog.interface.js';
import { CARD_INCLUDE, LIVE_CATEGORY, toCard, type UrlsFor } from '../catalog/catalog.mappers.js';
import { MediaService } from '../media/media.service.js';

// The same products the public catalogue shows; a product hidden later drops out of the list but keeps its row,
// so it comes back if the product is shown again.
const LIVE_PRODUCT = {
  isActive: true,
  deletedAt: null,
  category: LIVE_CATEGORY,
} as const satisfies Prisma.ProductWhereInput;

function notFound(): AppError {
  return new AppError(ErrorCode.NOT_FOUND, 'Product not found', HttpStatus.NOT_FOUND);
}

/**
 * A customer's saved products. Every query is scoped by the customer id from the token, so one customer
 * can neither read nor change another's list.
 */
@Injectable()
export class WishlistService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly media: MediaService,
  ) {}

  private readonly urls: UrlsFor = (key, width) => this.media.urls(key, width);

  /** Live saved products as catalogue cards, most recently saved first. */
  async list(customerId: string, locale: Locale): Promise<ProductCard[]> {
    const items = await this.prisma.db.customerWishlistItem.findMany({
      where: { customerId, product: LIVE_PRODUCT },
      include: { product: { include: CARD_INCLUDE } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    return items.map((item) => toCard(item.product, locale, this.urls));
  }

  async add(customerId: string, productId: string): Promise<void> {
    const product = await this.prisma.db.product.findFirst({
      where: { id: productId, ...LIVE_PRODUCT },
      select: { id: true },
    });
    if (!product) throw notFound();
    await this.prisma.db.customerWishlistItem.createMany({
      data: [{ customerId, productId: product.id }],
      skipDuplicates: true,
    });
  }

  async remove(customerId: string, productId: string): Promise<void> {
    await this.prisma.db.customerWishlistItem.deleteMany({ where: { customerId, productId } });
  }

  /** Adds the device's saved products that still exist and returns the merged list. */
  async merge(
    customerId: string,
    productIds: readonly string[],
    locale: Locale,
  ): Promise<ProductCard[]> {
    const unique = [...new Set(productIds)];
    if (unique.length > 0) {
      const live = await this.prisma.db.product.findMany({
        where: { id: { in: unique }, ...LIVE_PRODUCT },
        select: { id: true },
      });
      if (live.length > 0) {
        await this.prisma.db.customerWishlistItem.createMany({
          data: live.map((product) => ({ customerId, productId: product.id })),
          skipDuplicates: true,
        });
      }
    }
    return this.list(customerId, locale);
  }
}
