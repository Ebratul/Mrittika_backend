import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { seedReference } from '../../prisma/seed/reference.js';
import { UserRole } from '../../src/generated/prisma/client.js';
import {
  type AuthTestKit,
  bearer,
  createAuthTestApp,
  createStaff,
  staffSession,
} from './support/auth.js';

let kit: AuthTestKit;
let manager: [string, string];
let owner: [string, string];
const server = () => kit.app.getHttpServer();

beforeAll(async () => {
  kit = await createAuthTestApp({ env: { TRUST_PROXY: 'loopback' } });
  await seedReference(kit.prisma, {
    email: 'content-seed@test.example',
    password: 'content-seed-password',
  });
  manager = bearer((await staffSession(kit, UserRole.MANAGER)).accessToken);
  owner = bearer((await staffSession(kit, UserRole.SUPER_ADMIN)).accessToken);
});

afterAll(async () => {
  await kit.close();
});

beforeEach(async () => {
  await kit.reset();
});

const png = () =>
  sharp({ create: { width: 1800, height: 900, channels: 3, background: '#6b7f4a' } })
    .png()
    .toBuffer();

describe('menus', () => {
  it('lists program menus BASIC first and keeps one menu per tier', async () => {
    const menus = (await request(server()).get('/api/v1/program-menus').expect(200)).body as {
      tier: string;
      perHeadPrice: string;
      minGuests: number;
      items: unknown[];
    }[];
    expect(menus.map((m) => m.tier)).toEqual(['BASIC', 'STANDARD', 'PREMIUM']);
    expect(menus[0]).toMatchObject({ perHeadPrice: '500.00', minGuests: 50 });
    await request(server())
      .post('/api/v1/admin/program-menus')
      .set(...manager)
      .send({ tier: 'BASIC', nameBn: 'আরেকটি', perHeadPrice: '1', minGuests: 1 })
      .expect(409);
  });

  it('replaces and reorders menu items', async () => {
    const basic = await kit.prisma.programMenu.findUniqueOrThrow({ where: { tier: 'BASIC' } });
    const updated = (
      await request(server())
        .patch(`/api/v1/admin/program-menus/${basic.id}`)
        .set(...manager)
        .send({ items: [{ nameBn: 'পোলাও' }, { nameBn: 'রোস্ট' }, { nameBn: 'বোরহানি' }] })
        .expect(200)
    ).body as { items: { id: string; nameBn: string }[] };
    const ids = updated.items.map((item) => item.id);
    const reordered = (
      await request(server())
        .patch(`/api/v1/admin/program-menus/${basic.id}/items/reorder`)
        .set(...manager)
        .send({ ids: [...ids].reverse() })
        .expect(200)
    ).body as { items: { nameBn: string }[] };
    expect(reordered.items.map((item) => item.nameBn)).toEqual(['বোরহানি', 'রোস্ট', 'পোলাও']);
  });

  it('serves set menus by slug', async () => {
    const menu = (
      await request(server())
        .get('/api/v1/set-menus/set-menu-1')
        .query({ locale: 'en' })
        .expect(200)
    ).body as { name: string; pricePerPerson: string; minQty: number };
    expect(menu).toMatchObject({ name: 'Set Menu 1', pricePerPerson: '500.00', minQty: 10 });
    await request(server()).get('/api/v1/set-menus/set-menu-99').expect(404);
  });
});

describe('hero slides and gallery', () => {
  it('creates a slide, uploads its image and shows it publicly in order', async () => {
    const slide = (
      await request(server())
        .post('/api/v1/admin/hero-slides')
        .set(...manager)
        .send({ titleBn: 'ঘরোয়া স্বাদের ডালা', ctaLabelBn: 'অর্ডার করুন', ctaHref: '/shop' })
        .expect(201)
    ).body as { id: string; image: unknown };
    expect(slide.image).toBeNull();
    const withImage = (
      await request(server())
        .put(`/api/v1/admin/hero-slides/${slide.id}/image`)
        .set(...manager)
        .attach('file', await png(), 'hero.png')
        .expect(200)
    ).body as {
      image: { url: string; width: number };
    };
    expect(withImage.image.width).toBe(1600);
    expect((await fetch(withImage.image.url)).status).toBe(200);

    const second = (
      await request(server())
        .post('/api/v1/admin/hero-slides')
        .set(...manager)
        .send({ titleBn: 'প্রোগ্রাম বুকিং' })
        .expect(201)
    ).body as { id: string };
    const all = (
      await request(server())
        .get('/api/v1/admin/hero-slides')
        .set(...manager)
        .expect(200)
    ).body as { id: string }[];
    const ids = all.map((s) => s.id);
    await request(server())
      .patch('/api/v1/admin/hero-slides/reorder')
      .set(...manager)
      .send({ ids: [second.id, ...ids.filter((id) => id !== second.id)] })
      .expect(204);
    const publicSlides = (await request(server()).get('/api/v1/hero-slides').expect(200)).body as {
      id: string;
      title: string;
    }[];
    expect(publicSlides[0]?.id).toBe(second.id);
    await request(server())
      .patch('/api/v1/admin/hero-slides/reorder')
      .set(...manager)
      .send({ ids: [second.id] })
      .expect(ids.length > 1 ? 400 : 204);
  });

  it('builds an album with uploaded images', async () => {
    const album = (
      await request(server())
        .post('/api/v1/admin/gallery/albums')
        .set(...manager)
        .send({ titleBn: 'বিয়ের অনুষ্ঠান', titleEn: 'Wedding Feast' })
        .expect(201)
    ).body as { id: string; slug: string };
    expect(album.slug).toBe('wedding-feast');
    await request(server())
      .post(`/api/v1/admin/gallery/albums/${album.id}/images`)
      .set(...manager)
      .attach('file', await png(), 'a.png')
      .field('captionBn', 'খাবার পরিবেশন')
      .expect(201);
    const detail = (
      await request(server())
        .get(`/api/v1/gallery/albums/${album.slug}`)
        .query({ locale: 'en' })
        .expect(200)
    ).body as {
      title: string;
      imageCount: number;
      images: { caption: string; variants: unknown[] }[];
    };
    expect(detail).toMatchObject({ title: 'Wedding Feast', imageCount: 1 });
    expect(detail.images[0]).toMatchObject({ caption: 'খাবার পরিবেশন' });
    expect(detail.images[0]?.variants).toHaveLength(3);
  });
});

describe('reviews', () => {
  const review = { name: 'রাশেদা', rating: 5, text: 'খাবার গরম আর সময়মতো পেয়েছি, ধন্যবাদ।' };

  it('keeps reviews hidden until approved and reports the summary', async () => {
    const ip = '198.51.100.10';
    await request(server())
      .post('/api/v1/reviews')
      .set('X-Forwarded-For', ip)
      .send({ ...review, text: '<b>দারুণ</b> স্বাদ, আবার অর্ডার দেব।' })
      .expect(202);
    const stored = await kit.prisma.review.findFirstOrThrow({
      where: { text: 'দারুণ স্বাদ, আবার অর্ডার দেব।' },
    });
    expect(stored.isApproved).toBe(false);
    let list = (await request(server()).get('/api/v1/reviews').expect(200)).body as {
      data: { id: string }[];
    };
    expect(list.data.map((r) => r.id)).not.toContain(stored.id);

    await request(server())
      .post(`/api/v1/admin/reviews/${stored.id}/approve`)
      .set(...manager)
      .expect(200);
    list = (await request(server()).get('/api/v1/reviews').expect(200)).body as {
      data: { id: string }[];
      summary: { count: number; average: string; distribution: Record<string, number> };
    };
    const summary = (
      list as unknown as { summary: { count: number; distribution: Record<string, number> } }
    ).summary;
    expect(list.data.map((r) => r.id)).toContain(stored.id);
    expect(summary.count).toBeGreaterThanOrEqual(1);
    expect(summary.distribution['5']).toBeGreaterThanOrEqual(1);
  });

  it('answers bots with the same 202 and stores nothing; limits a network to five an hour', async () => {
    const before = await kit.prisma.review.count();
    await request(server())
      .post('/api/v1/reviews')
      .set('X-Forwarded-For', '198.51.100.20')
      .send({ ...review, website: 'http://spam.example' })
      .expect(202);
    expect(await kit.prisma.review.count()).toBe(before);

    for (let i = 0; i < 5; i += 1)
      await request(server())
        .post('/api/v1/reviews')
        .set('X-Forwarded-For', '198.51.100.30')
        .send(review)
        .expect(202);
    const limited = await request(server())
      .post('/api/v1/reviews')
      .set('X-Forwarded-For', '198.51.100.30')
      .send(review)
      .expect(429);
    expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
    await request(server())
      .post('/api/v1/reviews')
      .send({ ...review, rating: 6 })
      .expect(400);
    await request(server())
      .post('/api/v1/reviews')
      .send({ ...review, text: '<p></p><i>ok</i>   ' })
      .expect(400);
  });
});

describe('pages, settings and business profile', () => {
  it('serves and edits pages', async () => {
    const about = (
      await request(server()).get('/api/v1/pages/about').query({ locale: 'en' }).expect(200)
    ).body as { title: string };
    expect(about.title).toBe('About us');
    await request(server())
      .put('/api/v1/admin/pages/about')
      .set(...manager)
      .send({ titleBn: 'আমাদের কথা', bodyBn: '## মৃত্তিকা\nঘরোয়া রান্না।' })
      .expect(200);
    const bn = (await request(server()).get('/api/v1/pages/about').expect(200)).body as {
      title: string;
      body: string;
    };
    expect(bn).toMatchObject({ title: 'আমাদের কথা', body: '## মৃত্তিকা\nঘরোয়া রান্না।' });
  });

  it('validates settings against the registry and hides private ones', async () => {
    const publicSettings = (await request(server()).get('/api/v1/site-settings').expect(200))
      .body as Record<string, unknown>;
    expect(publicSettings).toMatchObject({
      'order.minLeadHours': 24,
      'order.sameDayAllowed': false,
    });
    expect(publicSettings).not.toHaveProperty('accounts.dailySalesTarget');
    await request(server())
      .put('/api/v1/admin/site-settings/payment.secret')
      .set(...owner)
      .send({ value: 'x' })
      .expect(400);
    await request(server())
      .put('/api/v1/admin/site-settings/order.minLeadHours')
      .set(...owner)
      .send({ value: 'twelve' })
      .expect(400);
    await request(server())
      .put('/api/v1/admin/site-settings/payment.bkashNumber')
      .set(...owner)
      .send({ value: '+880 1712-345678' })
      .expect(200);
    await request(server())
      .put('/api/v1/admin/site-settings/order.minLeadHours')
      .set(...manager)
      .send({ value: 12 })
      .expect(403);
    const after = (await request(server()).get('/api/v1/site-settings').expect(200)).body as Record<
      string,
      unknown
    >;
    expect(after['payment.bkashNumber']).toBe('01712345678');
  });

  it('answers concurrent reads of the business profile', async () => {
    const statuses = await Promise.all(
      ['bn', 'en', 'bn', 'en', 'bn', 'en'].map(
        async (locale) =>
          (await request(server()).get('/api/v1/business-profile').query({ locale })).status,
      ),
    );
    expect(statuses).toEqual([200, 200, 200, 200, 200, 200]);
  });

  it('replaces the business profile with validated contact details', async () => {
    const current = (await request(server()).get('/api/v1/business-profile').expect(200))
      .body as Record<string, unknown>;
    expect(current).toMatchObject({ nameBn: 'মৃত্তিকা ক্যাটারিং সার্ভিস', address: 'চট্টগ্রাম' });
    const body = {
      nameBn: 'মৃত্তিকা ক্যাটারিং সার্ভিস',
      nameEn: 'Mrittika Catering Service',
      addressBn: 'চট্টগ্রাম',
      phones: ['01812345678'],
      social: { facebook: 'https://facebook.com/mrittika' },
      stats: { yearsInBusiness: 5 },
    };
    await request(server())
      .put('/api/v1/admin/business-profile')
      .set(...owner)
      .send({ ...body, phones: ['12345'] })
      .expect(400);
    await request(server())
      .put('/api/v1/admin/business-profile')
      .set(...owner)
      .send(body)
      .expect(200);
    const saved = (
      await request(server()).get('/api/v1/business-profile').query({ locale: 'en' }).expect(200)
    ).body as { name: string; phones: string[] };
    expect(saved).toMatchObject({ name: 'Mrittika Catering Service', phones: ['01812345678'] });
  });
});

describe('delivery zones and riders', () => {
  it('lists active zones and manages them', async () => {
    const zones = (
      await request(server()).get('/api/v1/delivery-zones').query({ locale: 'en' }).expect(200)
    ).body as { name: string; suggestedCharge: string }[];
    expect(zones.length).toBeGreaterThanOrEqual(14);
    expect(zones.find((z) => z.name === 'Kotowali')).toMatchObject({
      name: 'Kotowali',
      suggestedCharge: '150.00',
    });
    const zone = (
      await request(server())
        .post('/api/v1/admin/delivery-zones')
        .set(...manager)
        .send({ nameBn: 'আগ্রাবাদ', nameEn: 'Agrabad', suggestedCharge: '120' })
        .expect(201)
    ).body as { id: string; slug: string };
    expect(zone.slug).toBe('agrabad');
    await request(server())
      .patch(`/api/v1/admin/delivery-zones/${zone.id}`)
      .set(...manager)
      .send({ isActive: false })
      .expect(200);
    const after = (await request(server()).get('/api/v1/delivery-zones').expect(200)).body as {
      id: string;
    }[];
    expect(after.map((z) => z.id)).not.toContain(zone.id);
  });

  it('manages riders and keeps riders with an account', async () => {
    const rider = (
      await request(server())
        .post('/api/v1/admin/riders')
        .set(...manager)
        .send({ name: 'Test Rider', phone: '01912345670' })
        .expect(201)
    ).body as { id: string };
    await createStaff(kit, { role: UserRole.RIDER, riderId: rider.id });
    await request(server())
      .delete(`/api/v1/admin/riders/${rider.id}`)
      .set(...manager)
      .expect(409);
    const loose = (
      await request(server())
        .post('/api/v1/admin/riders')
        .set(...manager)
        .send({ name: 'Loose Rider' })
        .expect(201)
    ).body as { id: string };
    await request(server())
      .delete(`/api/v1/admin/riders/${loose.id}`)
      .set(...manager)
      .expect(204);
  });
});
