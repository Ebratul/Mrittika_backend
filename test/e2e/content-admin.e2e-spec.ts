import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { seedReference } from '../../prisma/seed/reference.js';
import { UserRole } from '../../src/generated/prisma/client.js';
import { type AuthTestKit, bearer, createAuthTestApp, staffSession } from './support/auth.js';

let kit: AuthTestKit;
let manager: [string, string];
const server = () => kit.app.getHttpServer();

beforeAll(async () => {
  kit = await createAuthTestApp();
  await seedReference(kit.prisma, {
    email: 'content-admin-seed@test.example',
    password: 'content-admin-seed-password',
  });
  manager = bearer((await staffSession(kit, UserRole.MANAGER)).accessToken);
});

afterAll(async () => {
  await kit.close();
});

beforeEach(async () => {
  await kit.reset();
});

const admin = (path: string) => `/api/v1/admin/${path}`;
const png = () =>
  sharp({ create: { width: 900, height: 600, channels: 3, background: '#a0522d' } })
    .png()
    .toBuffer();

describe('admin categories', () => {
  it('creates, nests, reorders, updates and removes categories', async () => {
    const top = (
      await request(server())
        .post(admin('categories'))
        .set(...manager)
        .send({ nameBn: 'উৎসবের আইটেম', nameEn: 'Festive Items', type: 'SEASONAL' })
        .expect(201)
    ).body as { id: string; slug: string; sortOrder: number };
    expect(top.slug).toBe('festive-items');
    const child = (
      await request(server())
        .post(admin('categories'))
        .set(...manager)
        .send({ nameBn: 'ঈদ স্পেশাল', type: 'SEASONAL', parentId: top.id })
        .expect(201)
    ).body as { id: string; slug: string };
    await request(server())
      .post(admin('categories'))
      .set(...manager)
      .send({ nameBn: 'তৃতীয় স্তর', type: 'SEASONAL', parentId: child.id })
      .expect(422);
    await request(server())
      .patch(admin(`categories/${top.id}`))
      .set(...manager)
      .send({ parentId: top.id })
      .expect(422);
    await request(server())
      .patch(admin(`categories/${top.id}`))
      .set(...manager)
      .send({ parentId: child.id })
      .expect(422);

    const renamed = (
      await request(server())
        .patch(admin(`categories/${child.id}`))
        .set(...manager)
        .send({ nameEn: 'Eid Special', regenerateSlug: true })
        .expect(200)
    ).body as { slug: string };
    expect(renamed.slug).toBe('eid-special');
    expect(
      (
        (
          await request(server())
            .get(admin(`categories/${child.id}`))
            .set(...manager)
            .expect(200)
        ).body as { parentId: string }
      ).parentId,
    ).toBe(top.id);

    const roots = (
      (
        await request(server())
          .get(admin('categories'))
          .set(...manager)
          .expect(200)
      ).body as {
        id: string;
        parentId: string | null;
      }[]
    ).filter((row) => row.parentId === null);
    const ids = [top.id, ...roots.map((row) => row.id).filter((id) => id !== top.id)];
    const reordered = (
      await request(server())
        .patch(admin('categories/reorder'))
        .set(...manager)
        .send({ parentId: null, ids })
        .expect(200)
    ).body as { id: string }[];
    expect(reordered[0]?.id).toBe(top.id);
    await request(server())
      .patch(admin('categories/reorder'))
      .set(...manager)
      .send({ parentId: null, ids: [top.id] })
      .expect(400);

    await request(server())
      .delete(admin(`categories/${top.id}`))
      .set(...manager)
      .expect(409);
    await request(server())
      .delete(admin(`categories/${child.id}`))
      .set(...manager)
      .expect(204);
    await request(server())
      .delete(admin(`categories/${top.id}`))
      .set(...manager)
      .expect(204);
    await request(server())
      .get(admin(`categories/${top.id}`))
      .set(...manager)
      .expect(404);

    const again = (
      await request(server())
        .post(admin('categories'))
        .set(...manager)
        .send({ nameBn: 'উৎসবের আইটেম', nameEn: 'Festive Items', type: 'SEASONAL' })
        .expect(201)
    ).body as { slug: string };
    expect(again.slug).toBe('festive-items-2');
  });

  it('refuses to remove a category that still has products', async () => {
    const dala = await kit.prisma.category.findUniqueOrThrow({ where: { slug: 'dala' } });
    await request(server())
      .delete(admin(`categories/${dala.id}`))
      .set(...manager)
      .expect(409);
  });
});

describe('admin program and set menus', () => {
  it('revives a removed tier instead of blocking it', async () => {
    const premium = await kit.prisma.programMenu.findUniqueOrThrow({ where: { tier: 'PREMIUM' } });
    expect(
      (
        (
          await request(server())
            .get(admin(`program-menus/${premium.id}`))
            .set(...manager)
            .expect(200)
        ).body as { tier: string }
      ).tier,
    ).toBe('PREMIUM');
    await request(server())
      .delete(admin(`program-menus/${premium.id}`))
      .set(...manager)
      .expect(204);
    const visible = (await request(server()).get('/api/v1/program-menus').expect(200)).body as {
      tier: string;
    }[];
    expect(visible.map((menu) => menu.tier)).toEqual(['BASIC', 'STANDARD']);

    const created = (
      await request(server())
        .post(admin('program-menus'))
        .set(...manager)
        .send({
          tier: 'PREMIUM',
          nameBn: 'প্রিমিয়াম প্রোগ্রাম',
          perHeadPrice: '900',
          minGuests: 80,
          items: [{ nameBn: 'কাচ্চি' }],
        })
        .expect(201)
    ).body as {
      id: string;
      nameEn: string | null;
      perHeadPrice: string;
      items: { nameBn: string }[];
    };
    expect(created).toMatchObject({ id: premium.id, nameEn: null, perHeadPrice: '900.00' });
    expect(created.items.map((item) => item.nameBn)).toEqual(['কাচ্চি']);
    const admins = (
      await request(server())
        .get(admin('program-menus'))
        .set(...manager)
        .expect(200)
    ).body as { tier: string }[];
    expect(admins.map((menu) => menu.tier)).toEqual(['BASIC', 'STANDARD', 'PREMIUM']);
  });

  it('creates, edits, reorders and removes set menus', async () => {
    const created = (
      await request(server())
        .post(admin('set-menus'))
        .set(...manager)
        .send({
          nameBn: 'অফিস লাঞ্চ',
          nameEn: 'Office Lunch',
          pricePerPerson: '350.50',
          minQty: 20,
          items: [{ nameBn: 'ভাত' }, { nameBn: 'মুরগি' }, { nameBn: 'ডাল' }],
        })
        .expect(201)
    ).body as { id: string; slug: string; items: { id: string }[] };
    expect(created.slug).toBe('office-lunch');
    await request(server())
      .post(admin('set-menus'))
      .set(...manager)
      .send({ nameBn: 'অফিস', pricePerPerson: '-1', minQty: 1 })
      .expect(400);

    const itemIds = created.items.map((item) => item.id);
    const reorderedItems = (
      await request(server())
        .patch(admin(`set-menus/${created.id}/items/reorder`))
        .set(...manager)
        .send({ ids: [...itemIds].reverse() })
        .expect(200)
    ).body as { items: { nameBn: string }[] };
    expect(reorderedItems.items.map((item) => item.nameBn)).toEqual(['ডাল', 'মুরগি', 'ভাত']);

    const updated = (
      await request(server())
        .patch(admin(`set-menus/${created.id}`))
        .set(...manager)
        .send({ minQty: 25, isActive: false })
        .expect(200)
    ).body as { minQty: number; slug: string };
    expect(updated).toMatchObject({ minQty: 25, slug: 'office-lunch' });
    await request(server()).get('/api/v1/set-menus/office-lunch').expect(404);
    expect(
      (
        (
          await request(server())
            .get(admin(`set-menus/${created.id}`))
            .set(...manager)
            .expect(200)
        ).body as { isActive: boolean }
      ).isActive,
    ).toBe(false);

    const all = (
      await request(server())
        .get(admin('set-menus'))
        .set(...manager)
        .expect(200)
    ).body as { id: string }[];
    const order = [created.id, ...all.map((menu) => menu.id).filter((id) => id !== created.id)];
    await request(server())
      .patch(admin('set-menus/reorder'))
      .set(...manager)
      .send({ ids: order })
      .expect(204);
    const after = (
      await request(server())
        .get(admin('set-menus'))
        .set(...manager)
        .expect(200)
    ).body as { id: string }[];
    expect(after[0]?.id).toBe(created.id);

    await request(server())
      .delete(admin(`set-menus/${created.id}`))
      .set(...manager)
      .expect(204);
    await request(server())
      .get(admin(`set-menus/${created.id}`))
      .set(...manager)
      .expect(404);
  });
});

describe('admin hero slides and gallery', () => {
  it('edits and removes a slide and its stored image', async () => {
    const slide = (
      await request(server())
        .post(admin('hero-slides'))
        .set(...manager)
        .send({ titleBn: 'শীতের পিঠা' })
        .expect(201)
    ).body as { id: string };
    for (const ctaHref of ['//evil.example', '/\\evil.example', 'javascript:alert(1)'])
      await request(server())
        .patch(admin(`hero-slides/${slide.id}`))
        .set(...manager)
        .send({ ctaHref })
        .expect(400);
    await request(server())
      .patch(admin(`hero-slides/${slide.id}`))
      .set(...manager)
      .send({ ctaHref: '/menus/program' })
      .expect(200);
    const withImage = (
      await request(server())
        .put(admin(`hero-slides/${slide.id}/image`))
        .set(...manager)
        .attach('file', await png(), 'hero.png')
        .expect(200)
    ).body as { image: { url: string } };
    const replaced = (
      await request(server())
        .put(admin(`hero-slides/${slide.id}/image`))
        .set(...manager)
        .attach('file', await png(), 'hero2.png')
        .expect(200)
    ).body as { image: { url: string } };
    expect(replaced.image.url).not.toBe(withImage.image.url);
    expect((await fetch(withImage.image.url)).status).toBeGreaterThanOrEqual(400);

    await request(server())
      .patch(admin(`hero-slides/${slide.id}`))
      .set(...manager)
      .send({ isActive: false })
      .expect(200);
    const visible = (await request(server()).get('/api/v1/hero-slides').expect(200)).body as {
      id: string;
    }[];
    expect(visible.map((row) => row.id)).not.toContain(slide.id);

    await request(server())
      .delete(admin(`hero-slides/${slide.id}`))
      .set(...manager)
      .expect(204);
    expect((await fetch(replaced.image.url)).status).toBeGreaterThanOrEqual(400);
    await request(server())
      .patch(admin(`hero-slides/${slide.id}`))
      .set(...manager)
      .send({ isActive: true })
      .expect(404);
  });

  it('edits albums and their images', async () => {
    const album = (
      await request(server())
        .post(admin('gallery/albums'))
        .set(...manager)
        .send({ titleBn: 'জন্মদিন' })
        .expect(201)
    ).body as { id: string };
    const second = (
      await request(server())
        .post(admin('gallery/albums'))
        .set(...manager)
        .send({ titleBn: 'অফিস পার্টি' })
        .expect(201)
    ).body as { id: string };

    const upload = async (name: string) =>
      (
        await request(server())
          .post(admin(`gallery/albums/${album.id}/images`))
          .set(...manager)
          .attach('file', await png(), name)
          .expect(201)
      ).body as { id: string; url: string };
    const first = await upload('a.png');
    const next = await upload('b.png');

    await request(server())
      .patch(admin(`gallery/albums/${album.id}/images/reorder`))
      .set(...manager)
      .send({ ids: [next.id, first.id] })
      .expect(204);
    const captioned = (
      await request(server())
        .patch(admin(`gallery/images/${next.id}`))
        .set(...manager)
        .send({ captionBn: 'কেক কাটা', captionEn: 'Cake cutting' })
        .expect(200)
    ).body as { caption: string };
    expect(captioned.caption).toBe('কেক কাটা');

    const detail = (
      await request(server())
        .get(admin(`gallery/albums/${album.id}`))
        .set(...manager)
        .expect(200)
    ).body as { images: { id: string }[] };
    expect(detail.images.map((image) => image.id)).toEqual([next.id, first.id]);

    await request(server())
      .delete(admin(`gallery/images/${first.id}`))
      .set(...manager)
      .expect(204);
    expect((await fetch(first.url)).status).toBeGreaterThanOrEqual(400);

    const renamed = (
      await request(server())
        .patch(admin(`gallery/albums/${album.id}`))
        .set(...manager)
        .send({ titleEn: 'Birthday', regenerateSlug: true })
        .expect(200)
    ).body as { slug: string };
    expect(renamed.slug).toBe('birthday');

    const albums = (
      await request(server())
        .get(admin('gallery/albums'))
        .set(...manager)
        .expect(200)
    ).body as { id: string }[];
    const order = [second.id, ...albums.map((row) => row.id).filter((id) => id !== second.id)];
    await request(server())
      .patch(admin('gallery/albums/reorder'))
      .set(...manager)
      .send({ ids: order })
      .expect(204);
    const publicAlbums = (await request(server()).get('/api/v1/gallery/albums').expect(200))
      .body as { id: string }[];
    expect(publicAlbums[0]?.id).toBe(second.id);

    await request(server())
      .delete(admin(`gallery/albums/${album.id}`))
      .set(...manager)
      .expect(204);
    expect((await fetch(next.url)).status).toBeGreaterThanOrEqual(400);
    await request(server()).get('/api/v1/gallery/albums/birthday').expect(404);
  });
});

describe('admin pages, reviews, zones and riders', () => {
  it('lists pages for editing', async () => {
    const pages = (
      await request(server())
        .get(admin('pages'))
        .set(...manager)
        .expect(200)
    ).body as { slug: string }[];
    expect(pages.map((page) => page.slug)).toContain('about');
  });

  it('rejects and removes reviews', async () => {
    await request(server())
      .post('/api/v1/reviews')
      .send({ name: 'Karim', rating: 4, text: 'Good food, a little late.' })
      .expect(202);
    const pending = await kit.prisma.review.findFirstOrThrow({ where: { name: 'Karim' } });
    const listed = (
      await request(server())
        .get(admin('reviews'))
        .set(...manager)
        .expect(200)
    ).body as { data: { id: string; isApproved: boolean }[] };
    expect(listed.data.find((row) => row.id === pending.id)?.isApproved).toBe(false);

    await request(server())
      .post(admin(`reviews/${pending.id}/approve`))
      .set(...manager)
      .expect(200);
    const rejected = (
      await request(server())
        .post(admin(`reviews/${pending.id}/reject`))
        .set(...manager)
        .expect(200)
    ).body as { isApproved: boolean; approvedAt: string | null };
    expect(rejected).toMatchObject({ isApproved: false, approvedAt: null });
    await request(server())
      .delete(admin(`reviews/${pending.id}`))
      .set(...manager)
      .expect(204);
    await request(server())
      .post(admin(`reviews/${pending.id}/approve`))
      .set(...manager)
      .expect(404);
  });

  it('reorders and removes zones and edits riders', async () => {
    const zones = (
      await request(server())
        .get(admin('delivery-zones'))
        .set(...manager)
        .expect(200)
    ).body as { id: string }[];
    const ids = zones.map((zone) => zone.id);
    const last = ids.at(-1) ?? '';
    await request(server())
      .patch(admin('delivery-zones/reorder'))
      .set(...manager)
      .send({ ids: [last, ...ids.slice(0, -1)] })
      .expect(204);
    const reordered = (
      await request(server())
        .get(admin('delivery-zones'))
        .set(...manager)
        .expect(200)
    ).body as { id: string }[];
    expect(reordered[0]?.id).toBe(last);

    await request(server())
      .delete(admin(`delivery-zones/${last}`))
      .set(...manager)
      .expect(204);
    const remaining = (
      await request(server())
        .get(admin('delivery-zones'))
        .set(...manager)
        .expect(200)
    ).body as { id: string }[];
    expect(remaining.map((zone) => zone.id)).not.toContain(last);

    const rider = (
      await request(server())
        .post(admin('riders'))
        .set(...manager)
        .send({ name: 'Sumon' })
        .expect(201)
    ).body as { id: string };
    const edited = (
      await request(server())
        .patch(admin(`riders/${rider.id}`))
        .set(...manager)
        .send({ phone: '+8801712000111', isActive: false })
        .expect(200)
    ).body as { phone: string; isActive: boolean; hasAccount: boolean };
    expect(edited).toMatchObject({ phone: '01712000111', isActive: false, hasAccount: false });
    await request(server())
      .patch(admin(`riders/${rider.id}`))
      .set(...manager)
      .send({})
      .expect(400);
    const riders = (
      await request(server())
        .get(admin('riders'))
        .set(...manager)
        .expect(200)
    ).body as { id: string }[];
    expect(riders.at(-1)?.id).toBe(rider.id);
  });
});
