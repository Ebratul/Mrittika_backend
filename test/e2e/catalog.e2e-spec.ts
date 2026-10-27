import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { seedReference } from '../../prisma/seed/reference.js';
import { UserRole } from '../../src/generated/prisma/client.js';
import { type AuthTestKit, bearer, createAuthTestApp, staffSession } from './support/auth.js';

let kit: AuthTestKit;
let admin: [string, string];
const server = () => kit.app.getHttpServer();

interface Card {
  id: string;
  slug: string;
  name: string;
  kind: string;
  priceFrom: string | null;
  variants: { persons: number; price: string }[];
  image: { url: string; variants: { width: number; url: string }[] } | null;
}
interface Page<T> {
  data: T[];
  meta: { total: number; page: number; pageSize: number; totalPages: number };
}

beforeAll(async () => {
  kit = await createAuthTestApp();
  await seedReference(kit.prisma, {
    email: 'catalog-seed@test.example',
    password: 'catalog-seed-password',
  });
  admin = bearer((await staffSession(kit, UserRole.MANAGER)).accessToken);
});

afterAll(async () => {
  await kit.close();
});

beforeEach(async () => {
  await kit.resetThrottle();
});

async function categoryId(slug: string): Promise<string> {
  return (await kit.prisma.category.findUniqueOrThrow({ where: { slug } })).id;
}

async function createDala(body: Record<string, unknown> = {}, status = 201) {
  return request(server())
    .post('/api/v1/admin/products')
    .set(...admin)
    .send({
      categoryId: await categoryId('dala'),
      kind: 'DALA',
      nameBn: 'টেস্ট ডালা',
      variants: [
        { persons: 2, price: '1200.00' },
        { persons: 4, price: '2200.00' },
      ],
      components: [{ nameBn: 'চিকেন রোস্ট', quantityText: '২ পিস' }],
      ...body,
    })
    .expect(status);
}

describe('public catalogue', () => {
  it('returns the category tree with product counts and cache headers', async () => {
    const response = await request(server()).get('/api/v1/categories').expect(200);
    const dala = (response.body as { slug: string; productCount: number; name: string }[]).find(
      (c) => c.slug === 'dala',
    );
    expect(dala).toMatchObject({ name: 'ডালা', productCount: expect.any(Number) as number });
    expect(response.headers['cache-control']).toBe(
      'public, max-age=0, s-maxage=60, stale-while-revalidate=300',
    );
    expect(response.headers['x-cache-tags']).toBe('categories');
    const fromSite = await request(server())
      .get('/api/v1/categories')
      .set('Origin', 'http://localhost:3000')
      .expect(200);
    expect(fromSite.headers.vary).toMatch(/Origin/);
    expect(fromSite.headers.vary).toMatch(/Accept-Encoding/);
    const etag = response.headers.etag;
    expect(etag).toBeTruthy();
    await request(server())
      .get('/api/v1/categories')
      .set('If-None-Match', String(etag))
      .expect(304);
  });

  it('lists the six seeded dalas for /products?category=dala&pageSize=12', async () => {
    const response = await request(server())
      .get('/api/v1/products')
      .query({ category: 'dala', pageSize: 12 })
      .expect(200);
    const page = response.body as Page<Card>;
    const seeded = page.data.filter((card) => card.slug.endsWith('-dala'));
    expect(seeded.map((card) => card.slug).sort()).toEqual(
      [
        'beef-shahi-dala',
        'double-khandani-dala',
        'khandani-dala',
        'majbani-polaw-dala',
        'mutton-shahi-dala',
        'othity-appayan-dala',
      ].sort(),
    );
    for (const card of seeded) {
      expect(card.kind).toBe('DALA');
      expect(card.priceFrom).toBe('1000.00');
      expect(card.variants.map((v) => v.persons)).toEqual([2, 3, 4, 6, 8, 10]);
    }
    expect(response.headers['x-cache-tags']).toBe('products');
  });

  it('filters by persons, price, kind and stock, and sorts by price', async () => {
    const two = (
      await createDala(
        {
          nameBn: 'শুধু দুইজনের ডালা',
          variants: [{ persons: 2, price: '900.00' }],
        },
        201,
      )
    ).body as { id: string; slug: string };
    const six = (
      await request(server())
        .get('/api/v1/products')
        .query({ category: 'dala', persons: 6, pageSize: 24 })
        .expect(200)
    ).body as Page<Card>;
    expect(six.data.map((c) => c.slug)).not.toContain(two.slug);
    expect(six.data.length).toBeGreaterThanOrEqual(6);

    const pricey = (
      await request(server())
        .get('/api/v1/products')
        .query({ priceMin: '950', priceMax: '1000', pageSize: 24 })
        .expect(200)
    ).body as Page<Card>;
    expect(pricey.data.map((c) => c.slug)).toContain('khandani-dala');
    expect(pricey.data.map((c) => c.slug)).not.toContain(two.slug);
    expect(
      pricey.data.every((c) => Number(c.priceFrom) >= 950 && Number(c.priceFrom) <= 1000),
    ).toBe(true);

    const items = (
      await request(server())
        .get('/api/v1/products')
        .query({ kind: 'ITEM', pageSize: 24 })
        .expect(200)
    ).body as Page<Card>;
    expect(items.data.length).toBeGreaterThan(0);
    expect(items.data.every((c) => c.kind === 'ITEM')).toBe(true);

    for (const sort of ['price_asc', 'price_desc'] as const) {
      const page = (
        await request(server()).get('/api/v1/products').query({ sort, pageSize: 24 }).expect(200)
      ).body as Page<Card>;
      expect(page.data.length).toBeGreaterThan(1);
      const prices = page.data.map((c) => Number(c.priceFrom ?? Infinity));
      const sorted = [...prices].sort((a, b) => (sort === 'price_asc' ? a - b : b - a));
      expect(prices).toEqual(sorted);
    }

    await request(server())
      .patch(`/api/v1/admin/products/${two.id}/stock-status`)
      .set(...admin)
      .send({ stockStatus: 'OUT_OF_STOCK' })
      .expect(200);
    const inStock = (
      await request(server())
        .get('/api/v1/products')
        .query({ category: 'dala', inStock: 'true', pageSize: 24 })
        .expect(200)
    ).body as Page<Card>;
    expect(inStock.data.map((c) => c.slug)).not.toContain(two.slug);
    expect(inStock.data.map((c) => c.slug)).toContain('khandani-dala');
  });

  it('resolves names by locale with Bangla fallback', async () => {
    const en = (
      await request(server())
        .get('/api/v1/products/beef-shahi-dala')
        .query({ locale: 'en' })
        .expect(200)
    ).body as Card;
    expect(en.name).toBe('Beef Shahi Dala');
    const bnOnly = (await createDala({ nameBn: 'বাংলা নামের ডালা', nameEn: null }, 201)).body as {
      slug: string;
    };
    const fallback = (
      await request(server())
        .get(`/api/v1/products/${bnOnly.slug}`)
        .query({ locale: 'en' })
        .expect(200)
    ).body as Card;
    expect(fallback.name).toBe('বাংলা নামের ডালা');
    expect(bnOnly.slug).toBe('bangla-namer-dala');
  });

  it('finds products by Bangla and English search terms', async () => {
    for (const q of ['বিফ', 'beef', 'শাহী']) {
      const page = (
        await request(server()).get('/api/v1/products').query({ q, pageSize: 24 }).expect(200)
      ).body as Page<Card>;
      expect(page.data.map((c) => c.slug)).toContain('beef-shahi-dala');
    }
    const none = (await request(server()).get('/api/v1/products').query({ q: 'zzqxw' }).expect(200))
      .body as Page<Card>;
    expect(none.meta.total).toBe(0);
  });

  it('paginates with shop page sizes only', async () => {
    const page = (
      await request(server()).get('/api/v1/products').query({ pageSize: 9, page: 2 }).expect(200)
    ).body as Page<Card>;
    expect(page.meta).toMatchObject({ page: 2, pageSize: 9 });
    await request(server()).get('/api/v1/products').query({ pageSize: 50 }).expect(400);
    await request(server()).get('/api/v1/products').query({ sort: 'cheapest' }).expect(400);
  });

  it('shows product detail with variants, contents and related items, and 404 for unknown slugs', async () => {
    const detail = (await request(server()).get('/api/v1/products/khandani-dala').expect(200))
      .body as Card & {
      components: unknown[];
      related: Card[];
    };
    expect(detail.variants).toHaveLength(6);
    expect(detail.components.length).toBeGreaterThan(0);
    expect(detail.related.length).toBe(4);
    expect(detail.related.map((c) => c.slug)).not.toContain('khandani-dala');
    await request(server()).get('/api/v1/products/no-such-dala').expect(404);
  });
});

describe('category visibility', () => {
  it('hides products of a sub-category while its parent is inactive', async () => {
    const parent = await categoryId('dala');
    const child = await kit.prisma.category.create({
      data: { slug: 'eid-dala', nameBn: 'ঈদ ডালা', type: 'DALA', parentId: parent },
    });
    const product = (await createDala({ nameBn: 'ঈদের ডালা', categoryId: child.id })).body as {
      id: string;
      slug: string;
    };
    const listed = async (query: Record<string, string> = {}) =>
      (
        (
          await request(server())
            .get('/api/v1/products')
            .query({ pageSize: 24, ...query })
            .expect(200)
        ).body as { data: { slug: string }[] }
      ).data.map((card) => card.slug);
    expect(await listed({ category: 'dala' })).toContain(product.slug);

    await kit.prisma.category.update({ where: { id: parent }, data: { isActive: false } });
    try {
      expect(await listed()).not.toContain(product.slug);
      expect(await listed({ category: 'eid-dala' })).toEqual([]);
      await request(server()).get(`/api/v1/products/${product.slug}`).expect(404);
    } finally {
      await kit.prisma.category.update({ where: { id: parent }, data: { isActive: true } });
    }
    expect(await listed({ category: 'eid-dala' })).toEqual([product.slug]);
    await request(server())
      .delete(`/api/v1/admin/products/${product.id}`)
      .set(...admin)
      .expect(204);
    await request(server())
      .delete(`/api/v1/admin/categories/${child.id}`)
      .set(...admin)
      .expect(204);
  });
});

describe('admin products', () => {
  it('enforces pricing rules and rolls back a failed payload', async () => {
    await createDala({ basePrice: '100.00' }, 422);
    await createDala({ variants: [] }, 422);
    await request(server())
      .post('/api/v1/admin/products')
      .set(...admin)
      .send({
        categoryId: await categoryId('desserts'),
        kind: 'ITEM',
        nameBn: 'পায়েস',
        variants: [{ persons: 2, price: '1.00' }],
        basePrice: '100',
      })
      .expect(422);
    const before = await kit.prisma.product.count();
    await createDala(
      {
        nameBn: 'ভাঙা ডালা',
        variants: [{ persons: 2, price: '1.00', sku: 'DALA-BEEF-SHAHI-2' }],
      },
      409,
    );
    expect(await kit.prisma.product.count()).toBe(before);
  });

  it('updates variants, keeps removed ones for order history and keeps priceFrom in step', async () => {
    const created = (await createDala({ nameBn: 'পরিবর্তনের ডালা', nameEn: 'Change Dala' }, 201))
      .body as { id: string; slug: string; priceFrom: string };
    expect(created).toMatchObject({ slug: 'change-dala', priceFrom: '1200.00' });

    const updated = (
      await request(server())
        .patch(`/api/v1/admin/products/${created.id}`)
        .set(...admin)
        .send({
          nameEn: 'Renamed Dala',
          variants: [
            { persons: 4, price: '2000.00' },
            { persons: 6, price: '2900.00' },
          ],
        })
        .expect(200)
    ).body as { slug: string; priceFrom: string; variants: { persons: number; labelBn: string }[] };
    expect(updated.slug).toBe('change-dala');
    expect(updated.priceFrom).toBe('2000.00');
    expect(updated.variants.map((v) => [v.persons, v.labelBn])).toEqual([
      [4, '৪ জনের'],
      [6, '৬ জনের'],
    ]);
    const removed = await kit.prisma.productVariant.findFirstOrThrow({
      where: { productId: created.id, persons: 2 },
    });
    expect(removed.deletedAt).not.toBeNull();

    const back = (
      await request(server())
        .patch(`/api/v1/admin/products/${created.id}`)
        .set(...admin)
        .send({ variants: [{ persons: 2, price: '1100.00' }], regenerateSlug: true })
        .expect(200)
    ).body as { slug: string; priceFrom: string };
    expect(back).toMatchObject({ slug: 'renamed-dala', priceFrom: '1100.00' });
    expect(
      await kit.prisma.productVariant.count({ where: { productId: created.id, persons: 2 } }),
    ).toBe(1);

    const audit = await kit.prisma.auditLog.findFirstOrThrow({
      where: { action: 'catalog.update', entityId: created.id },
      orderBy: { createdAt: 'asc' },
    });
    expect(audit.before).toMatchObject({ slug: 'change-dala' });
  });

  it('keeps stored SKUs and labels when an update leaves them out', async () => {
    const created = (
      await createDala({
        nameBn: 'এসকেইউ ডালা',
        nameEn: 'Sku Dala',
        variants: [
          { persons: 2, price: '1000.00', sku: 'SKU-KEEP-2', labelBn: 'জুটি প্যাক' },
          { persons: 4, price: '1900.00' },
        ],
      })
    ).body as { id: string; variants: { sku: string }[] };
    expect(created.variants.map((v) => v.sku)).toEqual(['SKU-KEEP-2', 'SKU-DALA-4']);
    const updated = (
      await request(server())
        .patch(`/api/v1/admin/products/${created.id}`)
        .set(...admin)
        .send({
          nameEn: 'Sku Feast',
          regenerateSlug: true,
          variants: [
            { persons: 2, price: '1100' },
            { persons: 4, price: '1900.00' },
            { persons: 6, price: '2700.00' },
          ],
        })
        .expect(200)
    ).body as {
      slug: string;
      variants: { sku: string; labelBn: string; price: string }[];
    };
    expect(updated.slug).toBe('sku-feast');
    expect(updated.variants.map((v) => v.sku)).toEqual(['SKU-KEEP-2', 'SKU-DALA-4', 'SKU-FEAST-6']);
    expect(updated.variants[0]).toMatchObject({ labelBn: 'জুটি প্যাক', price: '1100.00' });
    await request(server())
      .delete(`/api/v1/admin/products/${created.id}`)
      .set(...admin)
      .expect(204);
  });

  it('duplicates a product as an inactive copy', async () => {
    const source = await kit.prisma.product.findUniqueOrThrow({
      where: { slug: 'mutton-shahi-dala' },
    });
    const copy = (
      await request(server())
        .post(`/api/v1/admin/products/${source.id}/duplicate`)
        .set(...admin)
        .expect(201)
    ).body as {
      nameBn: string;
      isActive: boolean;
      slug: string;
      variants: unknown[];
    };
    expect(copy).toMatchObject({
      nameBn: 'মাটন শাহী ডালা (কপি)',
      isActive: false,
      slug: 'mutton-shahi-dala-copy',
    });
    expect(copy.variants).toHaveLength(6);
  });

  it('reorders the products of a category only with the full id set', async () => {
    const dala = await categoryId('dala');
    const ids = (
      await kit.prisma.product.findMany({
        where: { categoryId: dala, deletedAt: null },
        orderBy: { sortOrder: 'asc' },
        select: { id: true },
      })
    ).map((p) => p.id);
    await request(server())
      .patch('/api/v1/admin/products/reorder')
      .set(...admin)
      .send({ categoryId: dala, ids: ids.slice(1) })
      .expect(400);
    const reversed = [...ids].reverse();
    await request(server())
      .patch('/api/v1/admin/products/reorder')
      .set(...admin)
      .send({ categoryId: dala, ids: reversed })
      .expect(204);
    const first = await kit.prisma.product.findFirstOrThrow({
      where: { categoryId: dala, deletedAt: null },
      orderBy: { sortOrder: 'asc' },
    });
    expect(first.id).toBe(reversed[0]);
  });

  it('previews and applies a bulk price change identically', async () => {
    const desserts = await categoryId('desserts');
    const body = { scope: { categoryId: desserts }, mode: 'percent', value: '10', roundTo: 5 };
    const preview = (
      await request(server())
        .post('/api/v1/admin/products/bulk-price/preview')
        .set(...admin)
        .send(body)
        .expect(200)
    ).body as { newPrice: string; oldPrice: string }[];
    expect(preview.length).toBeGreaterThan(0);
    expect(preview.every((row) => row.oldPrice === '500.00' && row.newPrice === '550.00')).toBe(
      true,
    );
    const applied = (
      await request(server())
        .post('/api/v1/admin/products/bulk-price/apply')
        .set(...admin)
        .send(body)
        .expect(200)
    ).body as unknown[];
    expect(applied).toEqual(preview);
    const firni = await kit.prisma.product.findUniqueOrThrow({ where: { slug: 'firni' } });
    expect([firni.basePrice?.toFixed(2), firni.priceFrom?.toFixed(2)]).toEqual([
      '550.00',
      '550.00',
    ]);
    await request(server())
      .post('/api/v1/admin/products/bulk-price/apply')
      .set(...admin)
      .send({ ...body, value: '900' })
      .expect(400);
  });

  it('bumps cache versions on admin changes', async () => {
    const before = (
      await request(server())
        .get('/api/v1/cache/versions')
        .query({ tags: 'products,product:beef-shahi-dala' })
        .expect(200)
    ).body as Record<string, number>;
    const beef = await kit.prisma.product.findUniqueOrThrow({ where: { slug: 'beef-shahi-dala' } });
    await request(server())
      .patch(`/api/v1/admin/products/${beef.id}`)
      .set(...admin)
      .send({ isHot: true })
      .expect(200);
    const after = (
      await request(server())
        .get('/api/v1/cache/versions')
        .query({ tags: 'products,product:beef-shahi-dala' })
        .expect(200)
    ).body as Record<string, number>;
    expect(after.products).toBe((before.products ?? 0) + 1);
    expect(after['product:beef-shahi-dala']).toBe((before['product:beef-shahi-dala'] ?? 0) + 1);
    await request(server()).get('/api/v1/cache/versions').query({ tags: 'secrets' }).expect(400);
  });
});

describe('product images on MinIO', () => {
  async function jpeg(width: number, height: number): Promise<Buffer> {
    return sharp({ create: { width, height, channels: 3, background: '#c27c4a' } })
      .withMetadata({ exif: { IFD0: { Model: 'Phone Camera', Artist: 'Someone' } } })
      .jpeg()
      .toBuffer();
  }

  it('stores WebP variants, serves them publicly and deletes them', async () => {
    const product = await kit.prisma.product.findUniqueOrThrow({
      where: { slug: 'beef-shahi-dala' },
    });
    const upload = await request(server())
      .post(`/api/v1/admin/products/${product.id}/images`)
      .set(...admin)
      .attach('file', await jpeg(2400, 1600), 'dala.jpg')
      .field('alt', 'বিফ শাহী ডালা')
      .expect(201);
    const image = upload.body as {
      id: string;
      storageKey: string;
      width: number;
      height: number;
      variants: { width: number; url: string }[];
    };
    expect([image.width, image.height]).toEqual([1600, 1067]);
    expect(image.variants.map((v) => v.width)).toEqual([400, 800, 1600]);

    for (const variant of image.variants) {
      const fetched = await fetch(variant.url);
      expect(fetched.status).toBe(200);
      expect(fetched.headers.get('content-type')).toBe('image/webp');
      expect(fetched.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
      const meta = await sharp(Buffer.from(await fetched.arrayBuffer())).metadata();
      expect(meta.width).toBe(variant.width);
      expect(meta.exif).toBeUndefined();
    }

    const card = (await request(server()).get('/api/v1/products/beef-shahi-dala').expect(200))
      .body as Card;
    expect(card.image?.url).toBe(image.variants[1]?.url);

    await request(server())
      .delete(`/api/v1/admin/products/${product.id}/images/${image.id}`)
      .set(...admin)
      .expect(204);
    for (const variant of image.variants)
      expect((await fetch(variant.url)).status).toBeGreaterThanOrEqual(400);
  });

  it('rejects other formats, disguised files, oversized files and missing files', async () => {
    const product = await kit.prisma.product.findUniqueOrThrow({
      where: { slug: 'khandani-dala' },
    });
    const url = `/api/v1/admin/products/${product.id}/images`;
    const gif = await sharp({ create: { width: 10, height: 10, channels: 3, background: '#000' } })
      .gif()
      .toBuffer();
    await request(server())
      .post(url)
      .set(...admin)
      .attach('file', gif, 'pic.jpg')
      .expect(422);
    await request(server())
      .post(url)
      .set(...admin)
      .attach('file', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), 'pic.png')
      .expect(422);
    await request(server())
      .post(url)
      .set(...admin)
      .attach('file', Buffer.alloc(5 * 1024 * 1024 + 10, 0xff), 'big.jpg')
      .expect(413);
    await request(server())
      .post(url)
      .set(...admin)
      .field('alt', 'nothing')
      .expect(400);
  });
});
