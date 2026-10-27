import { randomUUID } from 'node:crypto';

import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { seedReference } from '../../prisma/seed/reference.js';
import { dhakaDate, dhakaDayRange } from '../../src/common/time/dhaka.js';
import { Prisma, ProductKind, StockStatus, UserRole } from '../../src/generated/prisma/client.js';
import { pdfText } from '../support/pdf-text.js';
import {
  type AuthTestKit,
  bearer,
  createAuthTestApp,
  createStaff,
  loginCustomer,
  loginStaff,
  staffSession,
  uniquePhone,
} from './support/auth.js';

let kit: AuthTestKit;
let manager: [string, string];
let accountant: [string, string];
let kitchen: [string, string];
let zoneId: string;
let dala: { id: string; variantId: string; price: string };
let item: { id: string; price: string };
const server = () => kit.app.getHttpServer();
const DAY_MS = 24 * 60 * 60_000;

beforeAll(async () => {
  kit = await createAuthTestApp({ env: { TRUST_PROXY: 'loopback' } });
  await seedReference(kit.prisma, {
    email: 'orders-seed@test.example',
    password: 'orders-seed-password',
  });
  manager = bearer((await staffSession(kit, UserRole.MANAGER)).accessToken);
  accountant = bearer((await staffSession(kit, UserRole.ACCOUNTANT)).accessToken);
  kitchen = bearer((await staffSession(kit, UserRole.KITCHEN)).accessToken);
  zoneId = (await kit.prisma.deliveryZone.findUniqueOrThrow({ where: { slug: 'kotowali' } })).id;
  const product = await kit.prisma.product.findUniqueOrThrow({
    where: { slug: 'khandani-dala' },
    include: { variants: { where: { persons: 6 } } },
  });
  const variant = product.variants[0];
  if (!variant) throw new Error('seed has no 6-person khandani dala');
  dala = { id: product.id, variantId: variant.id, price: variant.price.toFixed(2) };
  const single = await kit.prisma.product.findFirstOrThrow({
    where: {
      kind: ProductKind.ITEM,
      isActive: true,
      stockStatus: StockStatus.IN_STOCK,
      basePrice: { not: null },
    },
  });
  item = { id: single.id, price: single.basePrice?.toFixed(2) ?? '0' };
});

afterAll(async () => {
  await kit.close();
});

beforeEach(async () => {
  await kit.resetThrottle();
});

const money = (value: Prisma.Decimal | string | number) => new Prisma.Decimal(value).toFixed(2);
const inDays = (days: number) => new Date(Date.now() + days * DAY_MS).toISOString();
const ip = () => `203.0.113.${String(Math.floor(Math.random() * 250))}`;

function cart(dalaQty = 1, itemQty = 2) {
  return {
    items: [
      { productId: dala.id, variantId: dala.variantId, quantity: dalaQty },
      { productId: item.id, quantity: itemQty },
    ],
    subtotal: money(
      new Prisma.Decimal(dala.price)
        .times(dalaQty)
        .plus(new Prisma.Decimal(item.price).times(itemQty)),
    ),
  };
}

function checkoutBody(phone = uniquePhone(), overrides: Record<string, unknown> = {}) {
  const { items, subtotal } = cart();
  return {
    items,
    contact: { name: 'রাশেদা খাতুন', phone },
    zoneId,
    address: { line: 'বাড়ি ১২, রোড ৩, নাসিরাবাদ', landmark: 'মসজিদের পাশে' },
    scheduledAt: inDays(3),
    notes: 'ঝাল কম',
    paymentIntent: 'COD',
    expectedSubtotal: subtotal,
    ...overrides,
  };
}

async function checkout(
  body: Record<string, unknown>,
  key = randomUUID(),
  token?: [string, string],
) {
  let call = request(server())
    .post('/api/v1/checkout')
    .set('Idempotency-Key', key)
    .set('X-Forwarded-For', ip());
  if (token) call = call.set(...token);
  return call.send(body);
}

async function placed(
  phone = uniquePhone(),
): Promise<{ id: string; orderNo: string; phone: string }> {
  const response = await checkout(checkoutBody(phone));
  expect(response.status, JSON.stringify(response.body)).toBe(201);
  const orderNo = (response.body as { orderNo: string }).orderNo;
  const order = await kit.prisma.order.findUniqueOrThrow({ where: { orderNo } });
  return { id: order.id, orderNo, phone };
}

async function eventually<T>(read: () => Promise<T>, done: (value: T) => boolean): Promise<T> {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const value = await read();
    if (done(value)) return value;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('condition not reached');
}

describe('checkout', () => {
  it('quotes server prices and the earliest delivery time', async () => {
    const { items, subtotal } = cart();
    const quote = (
      await request(server()).post('/api/v1/checkout/quote').send({ items }).expect(200)
    ).body as {
      subtotal: string;
      deliveryChargePending: boolean;
      earliestScheduledAt: string;
      items: { unitPrice: string; variantLabel: string | null }[];
    };
    expect(quote).toMatchObject({ subtotal, deliveryChargePending: true });
    expect(quote.items[0]).toMatchObject({ unitPrice: dala.price, variantLabel: '৬ জনের' });
    expect(Date.parse(quote.earliestScheduledAt)).toBeGreaterThan(Date.now() + 23 * 60 * 60_000);
  });

  it('places a guest order with the delivery charge pending and sends the received SMS', async () => {
    const phone = uniquePhone();
    const response = await checkout(checkoutBody(phone));
    expect(response.status).toBe(201);
    const body = response.body as {
      orderNo: string;
      status: string;
      total: string;
      trackingPath: string;
    };
    expect(body).toMatchObject({
      status: 'PENDING_CONFIRMATION',
      total: cart().subtotal,
      deliveryChargePending: true,
    });
    expect(body.orderNo).toMatch(/^MCS-\d{6}$/);
    const order = await kit.prisma.order.findUniqueOrThrow({
      where: { orderNo: body.orderNo },
      include: { items: true, statusHistory: true, customer: true },
    });
    expect(order).toMatchObject({
      deliveryCharge: null,
      source: 'WEB',
      paymentIntent: 'COD',
      contactPhone: phone,
    });
    expect(order.items.map((line) => line.variantLabelBn)).toEqual(['৬ জনের', null]);
    expect(order.statusHistory).toHaveLength(1);
    expect(order.customer).toMatchObject({ phone, name: 'রাশেদা খাতুন' });
    const notification = await eventually(
      () => kit.prisma.notification.findFirst({ where: { orderId: order.id } }),
      (row) => row?.status === 'SENT',
    );
    expect(notification).toMatchObject({ channel: 'SMS', template: 'order.received', to: phone });
    expect(kit.sms.sent.find((sms) => sms.to === phone)?.text).toContain(body.orderNo);
  });

  it('rejects a tampered subtotal with the current prices', async () => {
    const response = await checkout(checkoutBody(uniquePhone(), { expectedSubtotal: '1.00' }));
    expect(response.status).toBe(409);
    expect(response.body).toMatchObject({
      code: 'PRICE_CHANGED',
      details: { subtotal: cart().subtotal },
    });
  });

  it('refuses unavailable lines, minimums and duplicates', async () => {
    const setMenu = await kit.prisma.setMenu.findUniqueOrThrow({ where: { slug: 'set-menu-1' } });
    const out = await kit.prisma.product.create({
      data: {
        slug: `out-${randomUUID().slice(0, 8)}`,
        nameBn: 'শেষ হয়ে যাওয়া আইটেম',
        kind: ProductKind.ITEM,
        basePrice: new Prisma.Decimal('100'),
        priceFrom: new Prisma.Decimal('100'),
        stockStatus: StockStatus.OUT_OF_STOCK,
        // A category of its own, so seeded categories keep their prices for other suites.
        category: {
          create: {
            slug: `sold-out-${randomUUID().slice(0, 8)}`,
            nameBn: 'বিক্রি শেষ',
            type: 'A_LA_CARTE',
          },
        },
      },
    });
    const response = await request(server())
      .post('/api/v1/checkout/quote')
      .send({
        items: [
          { productId: out.id, quantity: 1 },
          { setMenuId: setMenu.id, quantity: setMenu.minQty - 1 },
          { productId: dala.id, quantity: 1 },
        ],
      })
      .expect(422);
    expect(response.body).toMatchObject({
      code: 'ITEM_UNAVAILABLE',
      details: [
        { path: 'items.0', reason: 'out of stock' },
        { path: 'items.1', reason: 'below the minimum quantity', minQty: setMenu.minQty },
        { path: 'items.2', reason: 'choose one of the offered sizes' },
      ],
    });
    await request(server())
      .post('/api/v1/checkout/quote')
      .send({
        items: [
          { productId: item.id, quantity: 1 },
          { productId: item.id, quantity: 2 },
        ],
      })
      .expect(400);
    await request(server())
      .post('/api/v1/checkout/quote')
      .send({ items: [{ productId: item.id, unitPrice: '1', quantity: 1 }] })
      .expect(400);
  });

  it('replays a retried checkout and refuses a reused key for another order', async () => {
    const key = randomUUID();
    const body = checkoutBody();
    const first = await checkout(body, key);
    const again = await checkout(body, key);
    expect(first.status).toBe(201);
    expect(again.status).toBe(200);
    expect((again.body as { orderNo: string }).orderNo).toBe(
      (first.body as { orderNo: string }).orderNo,
    );
    expect(await kit.prisma.order.count({ where: { contactPhone: body.contact.phone } })).toBe(1);
    const other = await checkout({ ...body, notes: 'অন্য অর্ডার' }, key);
    expect(other.status).toBe(422);
    expect(other.body).toMatchObject({ code: 'IDEMPOTENCY_MISMATCH' });
    await request(server()).post('/api/v1/checkout').send(body).expect(400);
  });

  it('numbers parallel checkouts uniquely and without gaps', async () => {
    const responses = await Promise.all(Array.from({ length: 20 }, () => checkout(checkoutBody())));
    expect(responses.map((response) => response.status)).toEqual(Array(20).fill(201));
    const numbers = responses
      .map((response) => Number((response.body as { orderNo: string }).orderNo.slice(4)))
      .sort((a, b) => a - b);
    expect(new Set(numbers).size).toBe(20);
    expect((numbers.at(-1) ?? 0) - (numbers[0] ?? 0)).toBe(19);
  });

  it('applies the lead time and the same-day rule from the settings', async () => {
    const soon = await checkout(
      checkoutBody(uniquePhone(), {
        scheduledAt: new Date(Date.now() + 2 * 60 * 60_000).toISOString(),
      }),
    );
    expect(soon.status).toBe(422);
    expect(soon.body).toMatchObject({ code: 'LEAD_TIME', details: { minLeadHours: 24 } });
    await kit.prisma.siteSetting.upsert({
      where: { key: 'order.minLeadHours' },
      create: { key: 'order.minLeadHours', value: 1 },
      update: { value: 1 },
    });
    await kit.prisma.siteSetting.upsert({
      where: { key: 'order.sameDayAllowed' },
      create: { key: 'order.sameDayAllowed', value: true },
      update: { value: true },
    });
    try {
      const sameDay = await checkout(
        checkoutBody(uniquePhone(), {
          scheduledAt: new Date(Date.now() + 2 * 60 * 60_000).toISOString(),
        }),
      );
      expect(sameDay.status, JSON.stringify(sameDay.body)).toBe(201);
    } finally {
      await kit.prisma.siteSetting.deleteMany({
        where: { key: { in: ['order.minLeadHours', 'order.sameDayAllowed'] } },
      });
    }
  });

  it('links the order to a signed-in customer and keeps it out of other accounts', async () => {
    const phone = uniquePhone();
    const session = await loginCustomer(kit, phone);
    const response = await checkout(
      checkoutBody(uniquePhone()),
      randomUUID(),
      bearer(session.accessToken),
    );
    expect(response.status).toBe(201);
    const orderNo = (response.body as { orderNo: string }).orderNo;
    const mine = (
      await request(server())
        .get('/api/v1/customers/me/orders')
        .set(...bearer(session.accessToken))
        .expect(200)
    ).body as {
      data: { orderNo: string }[];
    };
    expect(mine.data.map((order) => order.orderNo)).toEqual([orderNo]);
    await request(server())
      .get(`/api/v1/customers/me/orders/${orderNo}`)
      .set(...bearer(session.accessToken))
      .expect(200);
    const stranger = await loginCustomer(kit, uniquePhone());
    await request(server())
      .get(`/api/v1/customers/me/orders/${orderNo}`)
      .set(...bearer(stranger.accessToken))
      .expect(404);
    const stale = await checkout(checkoutBody(), randomUUID(), bearer('not-a-token'));
    expect(stale.status).toBe(401);
  });
});

describe('order lifecycle, payments and tracking', () => {
  it('walks checkout → DC 150 → confirmed → preparing → out → delivered with advance and cash', async () => {
    const order = await placed();
    const track = () =>
      request(server())
        .get('/api/v1/orders/track')
        .query({ orderNo: order.orderNo, phone: order.phone })
        .set('X-Forwarded-For', ip());
    expect((await track().expect(200)).body).toMatchObject({
      status: 'PENDING_CONFIRMATION',
      deliveryChargePending: true,
      deliveryCharge: null,
    });

    const status = (to: string, token = manager) =>
      request(server())
        .post(`/api/v1/admin/orders/${order.id}/status`)
        .set(...token)
        .send({ to });
    expect((await status('CONFIRMED').expect(422)).body).toMatchObject({
      code: 'DELIVERY_CHARGE_REQUIRED',
    });
    const detail = (
      await request(server())
        .get(`/api/v1/admin/orders/${order.id}`)
        .set(...manager)
        .expect(200)
    ).body as { suggestedCharge: string; whatsappLink: string };
    expect(detail.suggestedCharge).toBe('150.00');
    expect(detail.whatsappLink).toMatch(/^https:\/\/wa\.me\/880/);
    const charged = (
      await request(server())
        .patch(`/api/v1/admin/orders/${order.id}/charges`)
        .set(...manager)
        .send({ deliveryCharge: '150' })
        .expect(200)
    ).body as { total: string };
    const total = new Prisma.Decimal(cart().subtotal).plus(150);
    expect(charged.total).toBe(money(total));
    await status('CONFIRMED').expect(200);
    await eventually(
      () =>
        kit.prisma.notification.findFirst({
          where: { orderId: order.id, template: 'order.confirmed' },
        }),
      (row) => row?.status === 'SENT',
    );
    expect(kit.sms.sent.filter((sms) => sms.to === order.phone).at(-1)?.text).toContain(
      'ডেলিভারি চার্জ ৳১৫০',
    );

    await kit.prisma.order.update({
      where: { id: order.id },
      data: { scheduledAt: new Date(dhakaDayRange(dhakaDate(new Date())).end.getTime() - 60_000) },
    });
    const today = (
      await request(server())
        .get('/api/v1/kitchen/orders')
        .set(...kitchen)
        .expect(200)
    ).body as { id: string }[];
    expect(today.map((row) => row.id)).toContain(order.id);
    await status('PREPARING', accountant).expect(403);
    await request(server())
      .post(`/api/v1/kitchen/orders/${order.id}/preparing`)
      .set(...kitchen)
      .expect(200);
    expect((await status('OUT_FOR_DELIVERY').expect(422)).body).toMatchObject({
      code: 'RIDER_REQUIRED',
    });

    const rider = await kit.prisma.rider.create({ data: { name: 'Rifat', phone: uniquePhone() } });
    const riderUser = await createStaff(kit, { role: UserRole.RIDER, riderId: rider.id });
    const riderToken = bearer((await loginStaff(kit, riderUser.email)).accessToken);
    const otherRider = await kit.prisma.rider.create({ data: { name: 'Sumon' } });
    const otherToken = bearer(
      (
        await loginStaff(
          kit,
          (await createStaff(kit, { role: UserRole.RIDER, riderId: otherRider.id })).email,
        )
      ).accessToken,
    );
    await request(server())
      .put(`/api/v1/admin/orders/${order.id}/rider`)
      .set(...manager)
      .send({ riderId: rider.id })
      .expect(200);

    await request(server())
      .post(`/api/v1/admin/orders/${order.id}/payments`)
      .set(...manager)
      .send({ method: 'BKASH', amount: '500', isAdvance: true })
      .expect(403);
    await request(server())
      .post(`/api/v1/admin/orders/${order.id}/payments`)
      .set(...accountant)
      .send({
        method: 'BKASH',
        amount: '500',
        isAdvance: true,
        trxId: `TRX${randomUUID().slice(0, 8)}`,
      })
      .expect(201);
    await status('OUT_FOR_DELIVERY').expect(200);
    await request(server())
      .delete(`/api/v1/admin/orders/${order.id}/rider`)
      .set(...manager)
      .expect(409);

    const deliveries = (
      await request(server())
        .get('/api/v1/rider/deliveries')
        .set(...riderToken)
        .expect(200)
    ).body as { id: string; due: string }[];
    expect(deliveries.find((row) => row.id === order.id)?.due).toBe(money(total.minus(500)));
    await request(server())
      .post(`/api/v1/rider/deliveries/${order.id}/delivered`)
      .set(...otherToken)
      .expect(404);
    await request(server())
      .post(`/api/v1/rider/deliveries/${order.id}/cash`)
      .set(...otherToken)
      .send({ amount: '1' })
      .expect(404);
    expect(
      (
        await request(server())
          .post(`/api/v1/rider/deliveries/${order.id}/cash`)
          .set(...riderToken)
          .send({ amount: money(total) })
          .expect(422)
      ).body,
    ).toMatchObject({ code: 'PAYMENT_EXCEEDS_DUE' });
    await request(server())
      .post(`/api/v1/rider/deliveries/${order.id}/cash`)
      .set(...riderToken)
      .send({ amount: money(total.minus(500)) })
      .expect(201);
    await request(server())
      .post(`/api/v1/rider/deliveries/${order.id}/delivered`)
      .set(...riderToken)
      .expect(200);
    // A second tap is the illegal move it is (409), not a permission problem.
    expect(
      (
        await request(server())
          .post(`/api/v1/rider/deliveries/${order.id}/delivered`)
          .set(...riderToken)
          .expect(409)
      ).body,
    ).toMatchObject({ code: 'ILLEGAL_TRANSITION' });

    const final = (await track().expect(200)).body as Record<string, unknown>;
    expect(final).toMatchObject({
      status: 'DELIVERED',
      deliveryCharge: '150.00',
      total: money(total),
      paid: money(total),
      due: '0.00',
      paymentStatus: 'PAID',
    });
    expect((final.timeline as { status: string }[]).map((entry) => entry.status)).toEqual([
      'PENDING_CONFIRMATION',
      'CONFIRMED',
      'PREPARING',
      'OUT_FOR_DELIVERY',
      'DELIVERED',
    ]);
    expect(
      (
        await request(server())
          .post(`/api/v1/admin/orders/${order.id}/cancel`)
          .set(...manager)
          .send({ reason: 'customer changed mind' })
          .expect(409)
      ).body,
    ).toMatchObject({ code: 'ILLEGAL_TRANSITION' });
    const audit = await kit.prisma.auditLog.findMany({
      where: { entityId: order.id, action: 'order.status.change' },
    });
    expect(audit).toHaveLength(4);
  });

  it('rejects illegal moves and needs a reason to cancel', async () => {
    const order = await placed();
    expect(
      (
        await request(server())
          .post(`/api/v1/admin/orders/${order.id}/status`)
          .set(...manager)
          .send({ to: 'PREPARING' })
          .expect(409)
      ).body,
    ).toMatchObject({
      code: 'ILLEGAL_TRANSITION',
      details: { allowed: ['CONFIRMED', 'CANCELLED'] },
    });
    await request(server())
      .post(`/api/v1/admin/orders/${order.id}/cancel`)
      .set(...manager)
      .send({ reason: '' })
      .expect(400);
    await request(server())
      .post(`/api/v1/kitchen/orders/${order.id}/preparing`)
      .set(...kitchen)
      .expect(404);
    await request(server())
      .post(`/api/v1/admin/orders/${order.id}/cancel`)
      .set(...manager)
      .send({ reason: 'ফোনে পাওয়া যায়নি' })
      .expect(200);
    const cancelled = await kit.prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(cancelled).toMatchObject({ status: 'CANCELLED', cancelReason: 'ফোনে পাওয়া যায়নি' });
    await request(server())
      .patch(`/api/v1/admin/orders/${order.id}/charges`)
      .set(...manager)
      .send({ deliveryCharge: '100' })
      .expect(409);
  });

  it('keeps payments within the total, refunds within the payment and trx ids unique', async () => {
    const order = await placed();
    await request(server())
      .patch(`/api/v1/admin/orders/${order.id}/charges`)
      .set(...manager)
      .send({ deliveryCharge: '100' })
      .expect(200);
    const total = new Prisma.Decimal(cart().subtotal).plus(100);
    const pay = (body: Record<string, unknown>) =>
      request(server())
        .post(`/api/v1/admin/orders/${order.id}/payments`)
        .set(...accountant)
        .send(body);
    expect(
      (await pay({ method: 'CASH', amount: money(total.plus(1)) }).expect(422)).body,
    ).toMatchObject({ code: 'PAYMENT_EXCEEDS_DUE', details: { due: money(total) } });
    const trxId = `NGD${randomUUID().slice(0, 8)}`;
    const paid = (await pay({ method: 'NAGAD', amount: money(total), trxId }).expect(201)).body as {
      id: string;
      refundable: string;
    };
    expect(paid.refundable).toBe(money(total));
    await pay({ method: 'NAGAD', amount: '0.50', trxId }).expect(422);
    const other = await placed();
    await request(server())
      .post(`/api/v1/admin/orders/${other.id}/payments`)
      .set(...accountant)
      .send({ method: 'NAGAD', amount: '10', trxId })
      .expect(409);
    await pay({ method: 'CASH', amount: '10', trxId: 'CASH12345' }).expect(400);

    const refund = (amount: string) =>
      request(server())
        .post(`/api/v1/admin/orders/${order.id}/payments/${paid.id}/refund`)
        .set(...accountant)
        .send({ amount });
    expect((await refund(money(total.plus(1))).expect(422)).body).toMatchObject({
      details: { refundable: money(total) },
    });
    await refund('100').expect(201);
    let detail = (
      await request(server())
        .get(`/api/v1/admin/orders/${order.id}`)
        .set(...manager)
        .expect(200)
    ).body as { paymentStatus: string; due: string; payments: { refundable: string }[] };
    expect(detail).toMatchObject({ paymentStatus: 'PARTIAL', due: '100.00' });
    expect(detail.payments[0]?.refundable).toBe(money(total.minus(100)));
    await refund(money(total.minus(100))).expect(201);
    detail = (
      await request(server())
        .get(`/api/v1/admin/orders/${order.id}`)
        .set(...manager)
        .expect(200)
    ).body as typeof detail;
    expect(detail.paymentStatus).toBe('REFUNDED');
    await refund('1').expect(422);
  });

  it('refuses a discount or delivery charge that drops the total below what was paid', async () => {
    const order = await placed();
    await request(server())
      .patch(`/api/v1/admin/orders/${order.id}/charges`)
      .set(...manager)
      .send({ deliveryCharge: '150' })
      .expect(200);
    const total = new Prisma.Decimal(cart().subtotal).plus(150);
    await request(server())
      .post(`/api/v1/admin/orders/${order.id}/payments`)
      .set(...accountant)
      .send({ method: 'CASH', amount: money(total) })
      .expect(201);
    const lower = await request(server())
      .patch(`/api/v1/admin/orders/${order.id}/charges`)
      .set(...manager)
      .send({ discount: '50' })
      .expect(422);
    expect(lower.body).toMatchObject({ details: { paid: money(total) } });
    await request(server())
      .patch(`/api/v1/admin/orders/${order.id}/charges`)
      .set(...manager)
      .send({ deliveryCharge: '100' })
      .expect(422);
  });

  it('locks out tracking for a phone after repeated misses', async () => {
    const order = await placed();
    const lookup = (orderNo: string) =>
      request(server())
        .get('/api/v1/orders/track')
        .query({ orderNo, phone: order.phone })
        .set('X-Forwarded-For', ip());
    for (let n = 1; n <= 10; n += 1) await lookup(`MCS-9${String(n).padStart(5, '0')}`).expect(404);
    const locked = await lookup(order.orderNo).expect(429);
    expect(Number(locked.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('limits orders placed for one phone number', async () => {
    const phone = uniquePhone();
    for (let n = 0; n < 5; n += 1) expect((await checkout(checkoutBody(phone))).status).toBe(201);
    const sixth = await checkout(checkoutBody(phone));
    expect(sixth.status).toBe(429);
    expect(await kit.prisma.order.count({ where: { contactPhone: phone } })).toBe(5);
  });

  it('answers the same 404 for a wrong phone and an unknown order', async () => {
    const order = await placed();
    const wrongPhone = await request(server())
      .get('/api/v1/orders/track')
      .query({ orderNo: order.orderNo, phone: uniquePhone() })
      .expect(404);
    const unknown = await request(server())
      .get('/api/v1/orders/track')
      .query({ orderNo: 'MCS-999999', phone: order.phone })
      .expect(404);
    expect(wrongPhone.body).toMatchObject({
      code: 'NOT_FOUND',
      message: (unknown.body as { message: string }).message,
    });
    await request(server())
      .get('/api/v1/orders/track/invoice.pdf')
      .query({ orderNo: order.orderNo, phone: uniquePhone() })
      .expect(404);
  });
});

describe('admin orders', () => {
  it('enters a phone order, edits its lines while pending and limits the discount', async () => {
    const phone = uniquePhone();
    const created = (
      await request(server())
        .post('/api/v1/admin/orders')
        .set(...manager)
        .send({
          ...checkoutBody(phone),
          paymentIntent: undefined,
          expectedSubtotal: undefined,
          source: 'PHONE',
          deliveryCharge: '120',
          scheduledAt: inDays(0.1),
        })
        .expect(201)
    ).body as { id: string; source: string; deliveryCharge: string; createdBy: { name: string } };
    expect(created).toMatchObject({ source: 'PHONE', deliveryCharge: '120.00' });
    const updated = (
      await request(server())
        .put(`/api/v1/admin/orders/${created.id}/items`)
        .set(...manager)
        .send({ items: [{ productId: item.id, quantity: 3 }] })
        .expect(200)
    ).body as { subtotal: string; total: string };
    expect(updated.subtotal).toBe(money(new Prisma.Decimal(item.price).times(3)));
    expect(updated.total).toBe(money(new Prisma.Decimal(item.price).times(3).plus(120)));
    await request(server())
      .patch(`/api/v1/admin/orders/${created.id}/charges`)
      .set(...manager)
      .send({ discount: money(new Prisma.Decimal(updated.total).plus(1)) })
      .expect(422);
    await request(server())
      .patch(`/api/v1/admin/orders/${created.id}/charges`)
      .set(...manager)
      .send({ discount: '20' })
      .expect(200);
    await request(server())
      .post(`/api/v1/admin/orders/${created.id}/status`)
      .set(...manager)
      .send({ to: 'CONFIRMED' })
      .expect(200);
    await request(server())
      .put(`/api/v1/admin/orders/${created.id}/items`)
      .set(...manager)
      .send({ items: [{ productId: item.id, quantity: 1 }] })
      .expect(409);
  });

  it('lists, counts and exports with filters', async () => {
    const order = await placed();
    const listed = (
      await request(server())
        .get('/api/v1/admin/orders')
        .query({ q: order.phone.slice(-6), pageSize: 50 })
        .set(...manager)
        .expect(200)
    ).body as { data: { orderNo: string }[] };
    expect(listed.data.map((row) => row.orderNo)).toEqual([order.orderNo]);
    const counts = (
      await request(server())
        .get('/api/v1/admin/orders/counts')
        .set(...accountant)
        .expect(200)
    ).body as Record<string, number>;
    expect(counts.PENDING_CONFIRMATION).toBeGreaterThan(0);
    expect(Object.keys(counts)).toHaveLength(6);
    const csv = await request(server())
      .get('/api/v1/admin/orders/export.csv')
      .query({ q: order.orderNo })
      .set(...manager)
      .expect(200);
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.text.charCodeAt(0)).toBe(0xfeff);
    expect(csv.text).toContain(order.orderNo);
  });

  it('renders the cash memo and the kitchen ticket as PDF', { timeout: 60_000 }, async () => {
    const order = await placed();
    const invoice = await request(server())
      .get(`/api/v1/admin/orders/${order.id}/invoice.pdf`)
      .set(...manager)
      .buffer(true)
      .parse((response, done) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => chunks.push(chunk));
        response.on('end', () => {
          done(null, Buffer.concat(chunks));
        });
      })
      .expect(200);
    expect(invoice.headers['content-type']).toBe('application/pdf');
    const text = pdfText(invoice.body as Buffer).replace(/\s+/g, '');
    expect(text).toContain(order.orderNo);
    expect(text).toContain('খানদানিডালা');
    expect(text).toContain('পরেযোগহবে');
    expect(text).toContain('বাড়ি১২');
    const publicCopy = await request(server())
      .get('/api/v1/orders/track/invoice.pdf')
      .query({ orderNo: order.orderNo, phone: order.phone })
      .buffer(true)
      .parse((response, done) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => chunks.push(chunk));
        response.on('end', () => {
          done(null, Buffer.concat(chunks));
        });
      })
      .expect(200);
    expect(publicCopy.headers['content-type']).toBe('application/pdf');
    const publicText = pdfText(publicCopy.body as Buffer).replace(/\s+/g, '');
    expect(publicText).toContain(order.orderNo);
    expect(publicText).not.toContain('বাড়ি১২');
    await request(server())
      .get(`/api/v1/admin/orders/${order.id}/kitchen-ticket.pdf`)
      .set(...manager)
      .expect(200);
  });
});
