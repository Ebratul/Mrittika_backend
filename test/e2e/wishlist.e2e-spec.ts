import { randomUUID } from 'node:crypto';

import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { ProductKind, UserRole } from '../../src/generated/prisma/client.js';
import {
  type AuthTestKit,
  bearer,
  createAuthTestApp,
  loginCustomer,
  staffSession,
  uniquePhone,
} from './support/auth.js';

let kit: AuthTestKit;
const server = () => kit.app.getHttpServer();
let categoryId: string;
let hiddenCategoryId: string;

beforeAll(async () => {
  kit = await createAuthTestApp();
  const category = await kit.prisma.category.create({
    data: {
      slug: `wishlist-${randomUUID()}`,
      nameBn: 'উইশলিস্ট',
      nameEn: 'Wishlist',
      type: 'A_LA_CARTE',
    },
  });
  const hidden = await kit.prisma.category.create({
    data: {
      slug: `wishlist-hidden-${randomUUID()}`,
      nameBn: 'লুকানো',
      type: 'A_LA_CARTE',
      isActive: false,
    },
  });
  categoryId = category.id;
  hiddenCategoryId = hidden.id;
});

afterAll(async () => {
  await kit.close();
});

beforeEach(async () => {
  await kit.reset();
});

async function createProduct(
  data: { nameEn?: string | null; isActive?: boolean; deletedAt?: Date; categoryId?: string } = {},
): Promise<string> {
  const product = await kit.prisma.product.create({
    data: {
      categoryId: data.categoryId ?? categoryId,
      kind: ProductKind.ITEM,
      nameBn: 'চিকেন রোস্ট',
      nameEn: data.nameEn === undefined ? 'Chicken Roast' : data.nameEn,
      slug: `roast-${randomUUID()}`,
      basePrice: '250.00',
      priceFrom: '250.00',
      isActive: data.isActive ?? true,
      deletedAt: data.deletedAt ?? null,
    },
  });
  return product.id;
}

async function customer(): Promise<[string, string]> {
  return bearer((await loginCustomer(kit, uniquePhone())).accessToken);
}

function list(auth: [string, string], locale?: 'bn' | 'en') {
  return request(server())
    .get('/api/v1/customers/me/wishlist')
    .query(locale ? { locale } : {})
    .set(...auth);
}

function ids(response: request.Response): string[] {
  return (response.body as { id: string }[]).map((card) => card.id);
}

describe('customer wishlist access', () => {
  it('answers 401 without a token and with a staff token', async () => {
    const productId = randomUUID();
    const staff = await staffSession(kit, UserRole.SUPER_ADMIN);
    const calls = [
      () => request(server()).get('/api/v1/customers/me/wishlist'),
      () => request(server()).put(`/api/v1/customers/me/wishlist/${productId}`),
      () => request(server()).delete(`/api/v1/customers/me/wishlist/${productId}`),
      () =>
        request(server())
          .post('/api/v1/customers/me/wishlist/merge')
          .send({ productIds: [productId] }),
    ];
    for (const call of calls) {
      await call().expect(401);
      await call()
        .set(...bearer(staff.accessToken))
        .expect(401);
    }
  });
});

describe('customer wishlist', () => {
  it('saves idempotently and lists product cards newest first in the requested language', async () => {
    const auth = await customer();
    const first = await createProduct();
    const second = await createProduct({ nameEn: null });

    await list(auth).expect(200, []);
    await request(server())
      .put(`/api/v1/customers/me/wishlist/${first}`)
      .set(...auth)
      .expect(204);
    await request(server())
      .put(`/api/v1/customers/me/wishlist/${second}`)
      .set(...auth)
      .expect(204);
    await request(server())
      .put(`/api/v1/customers/me/wishlist/${first}`)
      .set(...auth)
      .expect(204);

    const english = await list(auth, 'en').expect(200);
    expect(ids(english)).toEqual([second, first]);
    expect(english.body).toEqual([
      expect.objectContaining({ id: second, name: 'চিকেন রোস্ট', nameEn: null }),
      expect.objectContaining({
        id: first,
        nameBn: 'চিকেন রোস্ট',
        nameEn: 'Chicken Roast',
        name: 'Chicken Roast',
        kind: 'ITEM',
        stockStatus: 'IN_STOCK',
        priceFrom: '250.00',
        image: null,
      }),
    ]);
    const bangla = await list(auth).expect(200);
    expect((bangla.body as { name: string }[])[1]?.name).toBe('চিকেন রোস্ট');
  });

  it('answers 404 for an unknown, inactive, removed or hidden-category product', async () => {
    const auth = await customer();
    const inactive = await createProduct({ isActive: false });
    const removed = await createProduct({ deletedAt: new Date() });
    const hidden = await createProduct({ categoryId: hiddenCategoryId });
    for (const id of [randomUUID(), inactive, removed, hidden]) {
      await request(server())
        .put(`/api/v1/customers/me/wishlist/${id}`)
        .set(...auth)
        .expect(404);
    }
    await request(server())
      .put('/api/v1/customers/me/wishlist/not-a-uuid')
      .set(...auth)
      .expect(400);
  });

  it('removes idempotently', async () => {
    const auth = await customer();
    const productId = await createProduct();
    await request(server())
      .put(`/api/v1/customers/me/wishlist/${productId}`)
      .set(...auth)
      .expect(204);
    for (let attempt = 0; attempt < 2; attempt += 1) {
      await request(server())
        .delete(`/api/v1/customers/me/wishlist/${productId}`)
        .set(...auth)
        .expect(204);
    }
    await request(server())
      .delete(`/api/v1/customers/me/wishlist/${randomUUID()}`)
      .set(...auth)
      .expect(204);
    await list(auth).expect(200, []);
  });

  it('drops a product from the list once it is hidden, and shows it again when restored', async () => {
    const auth = await customer();
    const productId = await createProduct();
    await request(server())
      .put(`/api/v1/customers/me/wishlist/${productId}`)
      .set(...auth)
      .expect(204);
    await kit.prisma.product.update({ where: { id: productId }, data: { isActive: false } });
    await list(auth).expect(200, []);
    await kit.prisma.product.update({ where: { id: productId }, data: { isActive: true } });
    expect(ids(await list(auth).expect(200))).toEqual([productId]);
  });

  it('merges the device list, skipping unknown and hidden ids and keeping what was saved', async () => {
    const auth = await customer();
    const saved = await createProduct();
    const fromDevice = await createProduct();
    const inactive = await createProduct({ isActive: false });
    await request(server())
      .put(`/api/v1/customers/me/wishlist/${saved}`)
      .set(...auth)
      .expect(204);

    const merged = await request(server())
      .post('/api/v1/customers/me/wishlist/merge')
      .query({ locale: 'en' })
      .set(...auth)
      .send({ productIds: [fromDevice, randomUUID(), saved, inactive, fromDevice] })
      .expect(200);
    expect(ids(merged).sort()).toEqual([saved, fromDevice].sort());
    expect((merged.body as { name: string }[])[0]?.name).toBe('Chicken Roast');

    const again = await request(server())
      .post('/api/v1/customers/me/wishlist/merge')
      .set(...auth)
      .send({ productIds: [fromDevice] })
      .expect(200);
    expect(ids(again).sort()).toEqual([saved, fromDevice].sort());
    await request(server())
      .post('/api/v1/customers/me/wishlist/merge')
      .set(...auth)
      .send({ productIds: [] })
      .expect(200);
  });

  it('rejects oversized, malformed and unknown-field merge bodies', async () => {
    const auth = await customer();
    const merge = (body: object) =>
      request(server())
        .post('/api/v1/customers/me/wishlist/merge')
        .set(...auth)
        .send(body);
    await merge({ productIds: Array.from({ length: 101 }, () => randomUUID()) }).expect(400);
    await merge({ productIds: ['nope'] }).expect(400);
    await merge({ productIds: [], customerId: randomUUID() }).expect(400);
    await merge({}).expect(400);
  });

  it("never shows or changes another customer's wishlist", async () => {
    const alice = await customer();
    const bob = await customer();
    const productId = await createProduct();
    await request(server())
      .put(`/api/v1/customers/me/wishlist/${productId}`)
      .set(...alice)
      .expect(204);

    await list(bob).expect(200, []);
    await request(server())
      .delete(`/api/v1/customers/me/wishlist/${productId}`)
      .set(...bob)
      .expect(204);
    expect(ids(await list(alice).expect(200))).toEqual([productId]);
  });
});
