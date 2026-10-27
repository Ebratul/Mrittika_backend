import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { seedReference } from '../../prisma/seed/reference.js';
import { Prisma, UserRole } from '../../src/generated/prisma/client.js';
import {
  type AuthTestKit,
  bearer,
  createAuthTestApp,
  staffSession,
  uniquePhone,
} from './support/auth.js';

let kit: AuthTestKit;
let manager: [string, string];
let accountant: [string, string];
let zoneId: string;
let basic: { id: string; minGuests: number; perHeadPrice: string };
const server = () => kit.app.getHttpServer();
const DAY_MS = 24 * 60 * 60_000;

beforeAll(async () => {
  kit = await createAuthTestApp({ env: { TRUST_PROXY: 'loopback' } });
  await seedReference(kit.prisma, {
    email: 'bookings-seed@test.example',
    password: 'bookings-seed-password',
  });
  manager = bearer((await staffSession(kit, UserRole.MANAGER)).accessToken);
  accountant = bearer((await staffSession(kit, UserRole.ACCOUNTANT)).accessToken);
  zoneId = (await kit.prisma.deliveryZone.findUniqueOrThrow({ where: { slug: 'kotowali' } })).id;
  const menu = await kit.prisma.programMenu.findUniqueOrThrow({ where: { tier: 'BASIC' } });
  basic = { id: menu.id, minGuests: menu.minGuests, perHeadPrice: menu.perHeadPrice.toFixed(2) };
});

afterAll(async () => {
  await kit.close();
});

beforeEach(async () => {
  await kit.resetThrottle();
});

let ipSequence = 0;
function requestBooking(body: Record<string, unknown>) {
  ipSequence += 1;
  return request(server())
    .post('/api/v1/bookings')
    .set('X-Forwarded-For', `198.18.0.${String(ipSequence)}`)
    .send({
      eventType: 'WEDDING',
      eventDate: new Date(Date.now() + 30 * DAY_MS).toISOString(),
      guests: 150,
      venue: 'কমিউনিটি সেন্টার, জিইসি মোড়',
      programMenuId: basic.id,
      contact: { name: 'Nasrin Akter', phone: uniquePhone() },
      ...body,
    });
}

async function sms(phone: string, template: string) {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const row = await kit.prisma.notification.findFirst({
      where: { to: phone, template, status: 'SENT' },
    });
    if (row) return kit.sms.sent.filter((message) => message.to === phone).at(-1)?.text ?? '';
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`no ${template} sent to ${phone}`);
}

describe('event bookings', () => {
  it('checks the guest minimum and the notice period', async () => {
    const few = await requestBooking({ guests: basic.minGuests - 1 });
    expect(few.status).toBe(422);
    expect(few.body).toMatchObject({ details: [{ path: 'guests' }] });
    const tomorrow = await requestBooking({
      eventDate: new Date(Date.now() + 2 * 60 * 60_000).toISOString(),
    });
    expect(tomorrow.status).toBe(422);
    expect(tomorrow.body).toMatchObject({ code: 'LEAD_TIME' });
  });

  it('quotes, confirms into an order with the advance, and messages in the request language', async () => {
    const phone = uniquePhone();
    const accepted = (
      await requestBooking({ contact: { name: 'Nasrin Akter', phone }, locale: 'en' }).expect(202)
    ).body as {
      ref: string;
      status: string;
      estimate: string;
    };
    const estimate = new Prisma.Decimal(basic.perHeadPrice).times(150).toFixed(2);
    expect(accepted).toMatchObject({ status: 'REQUESTED', estimate });
    expect(await sms(phone, 'booking.received')).toContain(`(${accepted.ref})`);

    const booking = await kit.prisma.eventBooking.findFirstOrThrow({
      where: { contactPhone: phone },
    });
    await request(server())
      .post(`/api/v1/admin/bookings/${booking.id}/confirm`)
      .set(...manager)
      .send({ zoneId, advance: { method: 'CASH', amount: '1000' } })
      .expect(409);
    await request(server())
      .post(`/api/v1/admin/bookings/${booking.id}/quote`)
      .set(...accountant)
      .send({ quotedAmount: '80000' })
      .expect(403);
    const quoted = (
      await request(server())
        .post(`/api/v1/admin/bookings/${booking.id}/quote`)
        .set(...manager)
        .send({ quotedAmount: '80000', note: 'বোরহানি সহ' })
        .expect(200)
    ).body as {
      status: string;
      quotedAmount: string;
    };
    expect(quoted).toMatchObject({ status: 'QUOTED', quotedAmount: '80000.00' });
    expect(await sms(phone, 'booking.quoted')).toContain('৳80,000');

    await request(server())
      .post(`/api/v1/admin/bookings/${booking.id}/confirm`)
      .set(...manager)
      .send({ zoneId, advance: { method: 'BKASH', amount: '90000' } })
      .expect(422);
    const confirmed = (
      await request(server())
        .post(`/api/v1/admin/bookings/${booking.id}/confirm`)
        .set(...manager)
        .send({ zoneId, advance: { method: 'BKASH', amount: '20000', trxId: 'BK20000ADV' } })
        .expect(200)
    ).body as {
      status: string;
      advanceAmount: string;
      order: { id: string; orderNo: string };
    };
    expect(confirmed).toMatchObject({ status: 'CONFIRMED', advanceAmount: '20000.00' });
    const order = await kit.prisma.order.findUniqueOrThrow({
      where: { id: confirmed.order.id },
      include: { items: true, payments: true },
    });
    expect(order).toMatchObject({
      source: 'ADMIN',
      status: 'PENDING_CONFIRMATION',
      deliveryCharge: null,
      eventBookingId: booking.id,
      paymentStatus: 'PARTIAL',
      locale: 'en',
    });
    expect(order.items).toEqual([
      expect.objectContaining({ persons: 150, quantity: 1, variantLabelBn: '১৫০ জন' }),
    ]);
    expect(order.items[0]?.lineTotal.toFixed(2)).toBe('80000.00');
    expect(order.payments.map((payment) => [payment.isAdvance, payment.amount.toFixed(2)])).toEqual(
      [[true, '20000.00']],
    );
    expect(await sms(phone, 'booking.confirmed')).toContain(confirmed.order.orderNo);

    const month = new Date(Date.now() + 30 * DAY_MS + 6 * 60 * 60_000).toISOString().slice(0, 7);
    const calendar = (
      await request(server())
        .get('/api/v1/admin/bookings/calendar')
        .query({ month })
        .set(...accountant)
        .expect(200)
    ).body as {
      bookings: { id: string }[];
    }[];
    expect(calendar.flatMap((day) => day.bookings.map((entry) => entry.id))).toContain(booking.id);

    const cancelled = (
      await request(server())
        .post(`/api/v1/admin/bookings/${booking.id}/cancel`)
        .set(...manager)
        .send({ reason: 'venue changed hands' })
        .expect(200)
    ).body as { status: string };
    expect(cancelled.status).toBe('CANCELLED');
    expect(await kit.prisma.order.findUniqueOrThrow({ where: { id: order.id } })).toMatchObject({
      status: 'CANCELLED',
      cancelReason: 'venue changed hands',
    });
    await request(server())
      .post(`/api/v1/admin/bookings/${booking.id}/complete`)
      .set(...manager)
      .expect(409);
    const audit = await kit.prisma.auditLog.findFirstOrThrow({
      where: { action: 'booking.cancel', entityId: booking.id },
    });
    expect(audit.entity).toBe('EventBooking');
  });

  it('cancels the booking when its order is cancelled', async () => {
    const phone = uniquePhone();
    await requestBooking({ contact: { name: 'Karim', phone } }).expect(202);
    const booking = await kit.prisma.eventBooking.findFirstOrThrow({
      where: { contactPhone: phone },
    });
    await request(server())
      .post(`/api/v1/admin/bookings/${booking.id}/quote`)
      .set(...manager)
      .send({ quotedAmount: '60000' })
      .expect(200);
    const confirmed = (
      await request(server())
        .post(`/api/v1/admin/bookings/${booking.id}/confirm`)
        .set(...manager)
        .send({ zoneId, advance: { method: 'CASH', amount: '10000' } })
        .expect(200)
    ).body as { order: { id: string } };
    await request(server())
      .post(`/api/v1/admin/orders/${confirmed.order.id}/cancel`)
      .set(...manager)
      .send({ reason: 'event postponed' })
      .expect(200);
    const after = (
      await request(server())
        .get(`/api/v1/admin/bookings/${booking.id}`)
        .set(...manager)
        .expect(200)
    ).body as {
      status: string;
      cancelReason: string;
    };
    expect(after).toMatchObject({ status: 'CANCELLED', cancelReason: 'event postponed' });
    await request(server())
      .post(`/api/v1/admin/bookings/${booking.id}/quote`)
      .set(...manager)
      .send({ quotedAmount: '1' })
      .expect(409);
  });

  it('lists bookings by month and status', async () => {
    const listed = (
      await request(server())
        .get('/api/v1/admin/bookings')
        .query({ status: 'REQUESTED', pageSize: 50 })
        .set(...manager)
        .expect(200)
    ).body as {
      data: { status: string }[];
    };
    expect(listed.data.every((entry) => entry.status === 'REQUESTED')).toBe(true);
    await request(server())
      .get('/api/v1/admin/bookings/calendar')
      .query({ month: '2026-13' })
      .set(...manager)
      .expect(400);
  });
});
