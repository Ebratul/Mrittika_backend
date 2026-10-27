import { describe, expect, it, vi } from 'vitest';

import {
  type Category,
  Prisma,
  type Product,
  type ProductImage,
  ProductKind,
  StockStatus,
} from '../../generated/prisma/client.js';
import type { PrismaService } from '../../prisma/prisma.service.js';
import type { MediaService } from '../media/media.service.js';
import { WishlistService } from './wishlist.service.js';

const CUSTOMER = '01970000-0000-7000-8000-0000000000c1';
const CATEGORY: Pick<Category, 'id' | 'slug' | 'nameBn' | 'nameEn'> = {
  id: '01970000-0000-7000-8000-0000000000ca',
  slug: 'dala',
  nameBn: 'ডালা',
  nameEn: 'Dala',
};

function product(id: string, overrides: Partial<Product> = {}): Product {
  const now = new Date('2026-10-27T06:00:00.000Z');
  return {
    id,
    categoryId: CATEGORY.id,
    kind: ProductKind.ITEM,
    nameBn: 'চিকেন রোস্ট',
    nameEn: 'Chicken Roast',
    slug: `product-${id.slice(-4)}`,
    descriptionBn: null,
    descriptionEn: null,
    basePrice: new Prisma.Decimal('250'),
    priceFrom: new Prisma.Decimal('250'),
    compareAtPrice: null,
    stockStatus: StockStatus.IN_STOCK,
    isHot: false,
    isFeatured: false,
    isActive: true,
    sortOrder: 0,
    minLeadHours: null,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    ...overrides,
  };
}

function image(productId: string): ProductImage {
  const now = new Date('2026-10-27T06:00:00.000Z');
  return {
    id: '01970000-0000-7000-8000-0000000000e1',
    productId,
    storageKey: 'products/roast',
    alt: 'রোস্ট',
    width: 1200,
    height: 800,
    sortOrder: 0,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };
}

function setup() {
  const db = {
    customerWishlistItem: {
      findMany: vi.fn(),
      createMany: vi.fn().mockResolvedValue({ count: 1 }),
      deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
    },
    product: { findFirst: vi.fn(), findMany: vi.fn() },
  };
  const media = {
    urls: vi.fn((key: string, width: number) => ({
      url: `https://media.example/${key}/800.webp`,
      variants: [{ width, url: `https://media.example/${key}/400.webp` }],
    })),
  };
  const wishlist = new WishlistService(
    { db } as unknown as PrismaService,
    media as unknown as MediaService,
  );
  return { wishlist, db };
}

describe('WishlistService.list', () => {
  it('returns live products as cards with the localized name, image and decimal price', async () => {
    const { wishlist, db } = setup();
    const roast = product('01970000-0000-7000-8000-000000000001');
    db.customerWishlistItem.findMany.mockResolvedValue([
      {
        product: { ...roast, category: CATEGORY, images: [image(roast.id)], variants: [] },
      },
    ]);

    const cards = await wishlist.list(CUSTOMER, 'en');

    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({
      id: roast.id,
      slug: roast.slug,
      kind: 'ITEM',
      nameBn: 'চিকেন রোস্ট',
      nameEn: 'Chicken Roast',
      name: 'Chicken Roast',
      priceFrom: '250.00',
      stockStatus: 'IN_STOCK',
      image: { url: 'https://media.example/products/roast/800.webp' },
      category: { name: 'Dala' },
    });
    const query = db.customerWishlistItem.findMany.mock.calls[0]?.[0] as {
      where: { customerId: string; product: Record<string, unknown> };
    };
    expect(query.where.customerId).toBe(CUSTOMER);
    expect(query.where.product).toMatchObject({ isActive: true, deletedAt: null });
  });

  it('falls back to Bangla and no image', async () => {
    const { wishlist, db } = setup();
    const roast = product('01970000-0000-7000-8000-000000000002', { nameEn: null });
    db.customerWishlistItem.findMany.mockResolvedValue([
      { product: { ...roast, category: CATEGORY, images: [], variants: [] } },
    ]);

    const [card] = await wishlist.list(CUSTOMER, 'en');

    expect(card).toMatchObject({ name: 'চিকেন রোস্ট', image: null });
  });
});

describe('WishlistService.add', () => {
  it('saves a live product for the caller and ignores a duplicate', async () => {
    const { wishlist, db } = setup();
    const id = '01970000-0000-7000-8000-000000000003';
    db.product.findFirst.mockResolvedValue({ id });

    await wishlist.add(CUSTOMER, id);

    expect(db.product.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id, isActive: true, deletedAt: null }) as unknown,
      }),
    );
    expect(db.customerWishlistItem.createMany).toHaveBeenCalledWith({
      data: [{ customerId: CUSTOMER, productId: id }],
      skipDuplicates: true,
    });
  });

  it('answers 404 for an unknown or hidden product and saves nothing', async () => {
    const { wishlist, db } = setup();
    db.product.findFirst.mockResolvedValue(null);

    await expect(
      wishlist.add(CUSTOMER, '01970000-0000-7000-8000-000000000004'),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(db.customerWishlistItem.createMany).not.toHaveBeenCalled();
  });
});

describe('WishlistService.remove', () => {
  it("deletes only the caller's row", async () => {
    const { wishlist, db } = setup();
    const id = '01970000-0000-7000-8000-000000000005';

    await wishlist.remove(CUSTOMER, id);

    expect(db.customerWishlistItem.deleteMany).toHaveBeenCalledWith({
      where: { customerId: CUSTOMER, productId: id },
    });
  });
});

describe('WishlistService.merge', () => {
  it('adds the live products once, skips unknown ids and returns the merged list', async () => {
    const { wishlist, db } = setup();
    const known = '01970000-0000-7000-8000-000000000006';
    const unknown = '01970000-0000-7000-8000-000000000007';
    db.product.findMany.mockResolvedValue([{ id: known }]);
    db.customerWishlistItem.findMany.mockResolvedValue([]);

    await expect(wishlist.merge(CUSTOMER, [known, unknown, known], 'bn')).resolves.toEqual([]);

    const lookup = db.product.findMany.mock.calls[0]?.[0] as { where: { id: { in: string[] } } };
    expect(lookup.where.id.in).toEqual([known, unknown]);
    expect(db.customerWishlistItem.createMany).toHaveBeenCalledWith({
      data: [{ customerId: CUSTOMER, productId: known }],
      skipDuplicates: true,
    });
    expect(db.customerWishlistItem.findMany).toHaveBeenCalledOnce();
  });

  it('writes nothing when no id matches or the list is empty', async () => {
    const { wishlist, db } = setup();
    db.product.findMany.mockResolvedValue([]);
    db.customerWishlistItem.findMany.mockResolvedValue([]);

    await wishlist.merge(CUSTOMER, ['01970000-0000-7000-8000-000000000008'], 'bn');
    await wishlist.merge(CUSTOMER, [], 'bn');

    expect(db.product.findMany).toHaveBeenCalledOnce();
    expect(db.customerWishlistItem.createMany).not.toHaveBeenCalled();
    expect(db.customerWishlistItem.findMany).toHaveBeenCalledTimes(2);
  });
});
