import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { seedReference } from '../../prisma/seed/reference.js';
import { OrderStatus, ProductKind, StockStatus } from '../../src/generated/prisma/client.js';
import { type AuthTestKit, createAuthTestApp, uniquePhone } from './support/auth.js';

const SITE = 'http://localhost:3000';
const CREDENTIALS = { app_key: 'test-key', app_secret: 'test-secret' };

interface GatewayPayment {
  amount: string;
  callbackURL: string;
  trxID: string;
  done: boolean;
}

/** Stands in for bKash: money moves only on execute, once. */
const gateway = {
  payments: new Map<string, GatewayPayment>(),
  grants: 0,
  executes: 0,
  /** What execute does next; `lost` takes the money but the answer never arrives. */
  mode: 'ok' as 'ok' | 'declined' | 'lost' | 'down',
};

function answer(path: string, body: Record<string, string>): { status: number; body: object } {
  if (path === 'token/grant') {
    gateway.grants += 1;
    const good = body.app_key === CREDENTIALS.app_key && body.app_secret === CREDENTIALS.app_secret;
    return {
      status: 200,
      body: good ? { statusCode: '0000', id_token: 'token-1', expires_in: 3600 } : {},
    };
  }
  if (gateway.mode === 'down') return { status: 500, body: {} };
  if (path === 'create') {
    const paymentID = `TR${randomUUID()}`;
    gateway.payments.set(paymentID, {
      amount: body.amount ?? '',
      callbackURL: body.callbackURL ?? '',
      trxID: randomUUID().replaceAll('-', '').slice(0, 10).toUpperCase(),
      done: false,
    });
    return {
      status: 200,
      body: { statusCode: '0000', paymentID, bkashURL: `https://pay.test/?paymentId=${paymentID}` },
    };
  }
  const payment = gateway.payments.get(body.paymentID ?? '');
  if (!payment) return { status: 200, body: { statusCode: '9999', statusMessage: 'System Error' } };
  if (path === 'execute') {
    gateway.executes += 1;
    if (gateway.mode === 'declined')
      return { status: 200, body: { statusCode: '2023', statusMessage: 'Insufficient Balance' } };
    if (payment.done) return { status: 200, body: { statusCode: '2062' } };
    payment.done = true;
    if (gateway.mode === 'lost') {
      gateway.mode = 'down';
      return { status: 500, body: {} };
    }
  }
  return {
    status: 200,
    body: {
      statusCode: '0000',
      transactionStatus: payment.done ? 'Completed' : 'Initiated',
      ...(payment.done && { trxID: payment.trxID }),
      amount: payment.amount,
      currency: 'BDT',
    },
  };
}

let bkash: Server;
let kit: AuthTestKit;
let zoneId: string;
let item: { id: string; price: string };
const server = () => kit.app.getHttpServer();

beforeAll(async () => {
  bkash = createServer((incoming, response) => {
    let text = '';
    incoming.on('data', (chunk: Buffer) => (text += chunk.toString()));
    incoming.on('end', () => {
      const path = (incoming.url ?? '').replace('/tokenized/checkout/', '');
      const reply = answer(path, JSON.parse(text) as Record<string, string>);
      response.writeHead(reply.status, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify(reply.body));
    });
  });
  await new Promise<void>((resolve) => bkash.listen(0, '127.0.0.1', resolve));
  kit = await createAuthTestApp({
    env: {
      SITE_URL: SITE,
      BKASH_BASE_URL: `http://127.0.0.1:${String((bkash.address() as AddressInfo).port)}`,
      BKASH_APP_KEY: CREDENTIALS.app_key,
      BKASH_APP_SECRET: CREDENTIALS.app_secret,
      BKASH_USERNAME: 'test-user',
      BKASH_PASSWORD: 'test-password',
    },
  });
  await seedReference(kit.prisma, {
    email: 'online-payments-seed@test.example',
    password: 'online-payments-seed-password',
  });
  zoneId = (await kit.prisma.deliveryZone.findUniqueOrThrow({ where: { slug: 'kotowali' } })).id;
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
  await new Promise((resolve) => bkash.close(resolve));
});

beforeEach(async () => {
  await kit.reset();
  gateway.mode = 'ok';
  gateway.executes = 0;
});

async function placeOrder(phone = uniquePhone()) {
  const response = await request(server())
    .post('/api/v1/checkout')
    .set('Idempotency-Key', randomUUID())
    .send({
      items: [{ productId: item.id, quantity: 1 }],
      contact: { name: 'রাশেদা খাতুন', phone },
      zoneId,
      address: { line: 'বাড়ি ১২, সড়ক ৩' },
      scheduledAt: new Date(Date.now() + 3 * 24 * 60 * 60_000).toISOString(),
      paymentIntent: 'BKASH',
      expectedSubtotal: item.price,
      locale: 'bn',
    })
    .expect(201);
  return { orderNo: (response.body as { orderNo: string }).orderNo, phone };
}

type Placed = Awaited<ReturnType<typeof placeOrder>>;
const start = (order: Placed) => request(server()).post('/api/v1/payments/bkash').send(order);

async function open(order: Placed): Promise<string> {
  const response = await start(order).expect(200);
  const { redirectUrl } = response.body as { redirectUrl: string };
  const id = new URL(redirectUrl).searchParams.get('paymentId');
  if (!id) throw new Error('no payment id');
  return id;
}

async function comeBack(paymentID: string, status: string): Promise<string> {
  const response = await request(server())
    .get('/api/v1/payments/bkash/callback')
    .query({ paymentID, status, signature: 'x' })
    .expect(302);
  return response.headers.location ?? '';
}

const stored = (order: Placed) =>
  kit.prisma.order.findUniqueOrThrow({
    where: { orderNo: order.orderNo },
    include: { payments: true, onlinePayments: true },
  });

describe('paying an order with bKash', () => {
  it('records the payment once, however often the customer comes back', async () => {
    const order = await placeOrder();
    const id = await open(order);
    const sent = gateway.payments.get(id);
    expect(sent).toMatchObject({ amount: item.price });
    expect(sent?.callbackURL).toMatch(/\/api\/v1\/payments\/bkash\/callback$/);
    expect((await stored(order)).paymentStatus).toBe('UNPAID');

    const page = `${SITE}/bn/order/${order.orderNo}?payment=`;
    const pages = await Promise.all([comeBack(id, 'success'), comeBack(id, 'success')]);
    expect(pages).toEqual([`${page}success`, `${page}success`]);
    // A late "cancel" from the browser's back button changes nothing.
    expect(await comeBack(id, 'cancel')).toBe(`${page}success`);

    const after = await stored(order);
    expect(after.paymentStatus).toBe('PAID');
    expect(after.payments).toHaveLength(1);
    expect(after.payments[0]).toMatchObject({
      method: 'BKASH',
      isAdvance: true,
      trxId: sent?.trxID,
      receivedById: null,
    });
    await start(order).expect(200, { redirectUrl: null });
  });

  it('does not believe the browser', async () => {
    const order = await placeOrder();
    const id = await open(order);
    gateway.mode = 'declined';
    expect(await comeBack(id, 'success')).toMatch(/payment=failed$/);
    expect((await stored(order)).payments).toHaveLength(0);
    expect(await comeBack('TR-unknown', 'success')).toBe(`${SITE}/`);
  });

  it('lets the customer cancel and try again', async () => {
    const order = await placeOrder();
    expect(await comeBack(await open(order), 'cancel')).toMatch(/payment=cancelled$/);
    expect(gateway.executes).toBe(0);
    expect(await comeBack(await open(order), 'success')).toMatch(/payment=success$/);
  });

  it('finds a payment whose answer was lost instead of charging twice', async () => {
    const order = await placeOrder();
    const id = await open(order);
    gateway.mode = 'lost';
    expect(await comeBack(id, 'success')).toMatch(/payment=pending$/);
    expect((await stored(order)).paymentStatus).toBe('UNPAID');
    gateway.mode = 'ok';
    const before = gateway.payments.size;
    await start(order).expect(200, { redirectUrl: null });
    expect(gateway.payments.size).toBe(before);
    expect((await stored(order)).paymentStatus).toBe('PAID');
  });

  it('takes nothing for an order cancelled in the meantime', async () => {
    const order = await placeOrder();
    const id = await open(order);
    await kit.prisma.order.update({
      where: { orderNo: order.orderNo },
      data: { status: OrderStatus.CANCELLED, cancelReason: 'changed plans' },
    });
    expect(await comeBack(id, 'success')).toMatch(/payment=failed$/);
    expect(gateway.executes).toBe(0);
    await start(order).expect(409);
  });

  it('takes nothing on an old page once another payment settled the order', async () => {
    const order = await placeOrder();
    const [first, second] = [await open(order), await open(order)];
    expect(await comeBack(second, 'success')).toMatch(/payment=success$/);
    expect(await comeBack(first, 'success')).toMatch(/payment=failed$/);
    expect(gateway.executes).toBe(1);
    expect((await stored(order)).payments).toHaveLength(1);
  });

  it('needs the phone of the order, and reuses its token', async () => {
    const order = await placeOrder();
    await start({ ...order, phone: uniquePhone() }).expect(404);
    await open(order);
    expect(gateway.grants).toBe(1);
  });

  it('answers 503 while bKash is down', async () => {
    const order = await placeOrder();
    gateway.mode = 'down';
    await start(order).expect(503);
  });

  it('tells the website what it can offer', async () => {
    await request(server())
      .get('/api/v1/payments/methods')
      .expect(200, { bkash: { online: true, demo: false } });
  });
});
