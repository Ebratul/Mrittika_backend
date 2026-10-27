import ExcelJS from 'exceljs';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createSeedClient } from '../../prisma/seed/client.js';
import { seedDemo } from '../../prisma/seed/demo.js';
import { seedReference } from '../../prisma/seed/reference.js';
import { DEMO_DAY, DEMO_ORDERS } from '../../prisma/seed-data/demo.js';
import { dhakaDate } from '../../src/common/time/dhaka.js';
import { Prisma, type PrismaClient, UserRole } from '../../src/generated/prisma/client.js';
import { InventoryService } from '../../src/modules/inventory/inventory.service.js';
import { AccountsQueue } from '../../src/modules/jobs/accounts.queue.js';
import { CASH_BOOK_HEADERS, STOCK_HEADERS } from '../../src/modules/reports/xlsx.js';
import { type AuthTestKit, bearer, createAuthTestApp, staffSession } from './support/auth.js';
import { suiteDatabase } from './support/database.js';

let kit: AuthTestKit;
let seedClient: PrismaClient;
let database: Awaited<ReturnType<typeof suiteDatabase>>;
let accountant: [string, string];
let kitchen: [string, string];
let manager: [string, string];
const server = () => kit.app.getHttpServer();
// The suite runs on 2026-10-27 in Dhaka, two days after the demo day, whatever the wall clock says.
const NOW = Date.parse('2026-10-27T06:00:00.000Z');
const today = () => dhakaDate(kit.clock.now());
const yesterday = () => dhakaDate(new Date(kit.clock.now().getTime() - 24 * 60 * 60_000));
const sum = (values: readonly string[]) =>
  values.reduce((total, value) => total.plus(value), new Prisma.Decimal(0)).toFixed(2);

beforeAll(async () => {
  database = await suiteDatabase('accounts_suite');
  seedClient = createSeedClient({ DATABASE_URL: database.url });
  await seedReference(seedClient, {
    email: 'accounts-seed@test.example',
    password: 'accounts-seed-password',
  });
  await seedDemo(seedClient, { NODE_ENV: 'test' });
  kit = await createAuthTestApp({ env: { DATABASE_URL: database.url, QUEUE_WORKERS: 'false' } });
  kit.clock.advance(NOW - Date.now());
  accountant = bearer((await staffSession(kit, UserRole.ACCOUNTANT)).accessToken);
  kitchen = bearer((await staffSession(kit, UserRole.KITCHEN)).accessToken);
  manager = bearer((await staffSession(kit, UserRole.MANAGER)).accessToken);
});

afterAll(async () => {
  await kit.close();
  await seedClient.$disconnect();
  await database.drop();
});

beforeEach(async () => {
  await kit.resetThrottle();
});

async function workbook(path: string): Promise<ExcelJS.Workbook> {
  const response = await request(server())
    .get(path)
    .set(...accountant)
    .buffer(true)
    .parse((res, done) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => {
        done(null, Buffer.concat(chunks));
      });
    })
    .expect(200);
  expect(response.headers['content-type']).toContain('spreadsheetml');
  const book = new ExcelJS.Workbook();
  // exceljs declares load() with its own ArrayBuffer-based Buffer type.
  const bytes = response.body as Buffer;
  await book.xlsx.load(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as never,
  );
  return book;
}

function tab(book: ExcelJS.Workbook, name: string): ExcelJS.Worksheet {
  const sheet = book.getWorksheet(name);
  if (!sheet) throw new Error(`no ${name} tab`);
  return sheet;
}

const rowValues = (sheet: ExcelJS.Worksheet, index: number) =>
  (sheet.getRow(index).values as unknown[]).slice(1);

describe('daily cash book', () => {
  it('reproduces the demo day 2026-10-25 (cash 24,230 · bKash 7,990 · Nagad 6,350 · bank 2,000)', async () => {
    const report = (
      await request(server())
        .get('/api/v1/admin/reports/cash-book')
        .query({ date: DEMO_DAY })
        .set(...accountant)
        .expect(200)
    ).body as {
      rows: {
        cash: string;
        bkash: string;
        nagad: string;
        bank: string;
        deliveryCharge: string;
        advance: string;
        persons: number;
        foodDetails: string;
      }[];
      totals: Record<string, string | number>;
    };
    expect(report.rows).toHaveLength(DEMO_ORDERS.length);
    expect(report.totals).toMatchObject({
      cash: '24230.00',
      bkash: '7990.00',
      nagad: '6350.00',
      bank: '2000.00',
      received: '40570.00',
      deliveryCharge: '2570.00',
      advance: '5000.00',
    });
    for (const column of ['cash', 'bkash', 'nagad', 'bank', 'deliveryCharge', 'advance'] as const)
      expect(sum(report.rows.map((row) => row[column]))).toBe(report.totals[column]);
    expect(report.totals.persons).toBe(
      DEMO_ORDERS.reduce((total, order) => total + order.persons, 0),
    );
    expect(report.rows[0]?.foodDetails).toMatch(/ডালা \(.+ জনের\) × ১/);
  });

  it('exports the sheet with the owner’s columns and a totals row', async () => {
    const book = await workbook(`/api/v1/admin/reports/cash-book?date=${DEMO_DAY}&format=xlsx`);
    const sheet = tab(book, '25.10.26');
    expect(rowValues(sheet, 1)).toEqual([...CASH_BOOK_HEADERS]);
    expect(sheet.views[0]).toMatchObject({ state: 'frozen', ySplit: 1 });
    const totals = rowValues(sheet, sheet.rowCount);
    expect(totals[0]).toBe('Total');
    expect(totals.slice(7, 11)).toEqual([24230, 7990, 2000, 6350]);
    expect(book.getWorksheet('Cost details')).toBeDefined();
    const pdf = await request(server())
      .get('/api/v1/admin/reports/cash-book')
      .query({ date: DEMO_DAY, format: 'pdf' })
      .set(...accountant)
      .expect(200);
    expect(pdf.headers['content-type']).toBe('application/pdf');
  });
});

describe('daily accounts', () => {
  it('rolls the demo day into the month with purchases, expenses and net', async () => {
    const report = (
      await request(server())
        .get('/api/v1/admin/reports/daily-accounts')
        .query({ month: '2026-10' })
        .set(...accountant)
        .expect(200)
    ).body as {
      days: {
        date: string;
        sale: string;
        net: string;
        purchases: Record<string, string>;
        expenses: Record<string, string>;
        expenseTotal: string;
        purchaseTotal: string;
      }[];
      totals: { sale: string; net: string };
    };
    expect(report.days).toHaveLength(31);
    const day = report.days.find((entry) => entry.date === DEMO_DAY);
    expect(day).toMatchObject({
      sale: '40570.00',
      purchaseTotal: '6800.00',
      expenseTotal: '8050.00',
      net: '25720.00',
    });
    expect(day?.purchases.CHICKEN).toBe('6800.00');
    expect(day?.expenses).toMatchObject({ MARKETING: '3000.00', DAILY_COST: '5050.00' });
    expect(report.totals.sale).toBe(sum(report.days.map((entry) => entry.sale)));
    expect(report.totals.net).toBe(sum(report.days.map((entry) => entry.net)));
    const book = await workbook('/api/v1/admin/reports/daily-accounts?month=2026-10&format=xlsx');
    expect(rowValues(tab(book, '2026-10'), 1).slice(0, 5)).toEqual([
      'Date',
      'Sale',
      'DC',
      'Person',
      'Grocery',
    ]);
  });
});

describe('stock', () => {
  it('shows Chicken Roast 13 + 160 − 63 = 110 worth ৳4,675.00 and chains snapshots across days', async () => {
    const report = (
      await request(server())
        .get('/api/v1/admin/reports/stock')
        .query({ date: DEMO_DAY })
        .set(...accountant)
        .expect(200)
    ).body as {
      rows: {
        nameEn: string;
        opening: string;
        purchase: string;
        total: string;
        consumption: string;
        closing: string;
        closingValue: string;
      }[];
    };
    expect(report.rows.find((row) => row.nameEn === 'Chicken Roast')).toMatchObject({
      opening: '13.000',
      purchase: '160.000',
      total: '173.000',
      consumption: '63.000',
      closing: '110.000',
      closingValue: '4675.00',
    });
    const inventory = kit.app.get(InventoryService);
    await inventory.snapshot(DEMO_DAY);
    await inventory.snapshot('2026-10-26');
    const roast = await kit.prisma.inventoryItem.findUniqueOrThrow({
      where: { slug: 'chicken-roast' },
    });
    const [first, next] = await Promise.all(
      [DEMO_DAY, '2026-10-26'].map((day) =>
        kit.prisma.stockDaySnapshot.findUniqueOrThrow({
          where: { itemId_date: { itemId: roast.id, date: new Date(`${day}T00:00:00Z`) } },
        }),
      ),
    );
    expect(first?.closingQty.toFixed(3)).toBe('110.000');
    expect(next?.openingQty.toFixed(3)).toBe(first?.closingQty.toFixed(3));
    const book = await workbook(`/api/v1/admin/reports/stock?date=${DEMO_DAY}&format=xlsx`);
    expect(rowValues(tab(book, DEMO_DAY), 1)).toEqual([...STOCK_HEADERS]);
  });

  it("lets the kitchen record today's consumption and waste only", async () => {
    const roast = await kit.prisma.inventoryItem.findUniqueOrThrow({
      where: { slug: 'chicken-roast' },
    });
    const move = (token: [string, string], body: Record<string, unknown>) =>
      request(server())
        .post('/api/v1/admin/inventory/movements')
        .set(...token)
        .send({ itemId: roast.id, ...body });
    expect(
      (await move(kitchen, { type: 'CONSUMPTION', quantity: '5' }).expect(201)).body,
    ).toMatchObject({ quantity: '-5.000', date: today() });
    await move(kitchen, { type: 'WASTE', quantity: '1', date: yesterday() }).expect(403);
    await move(kitchen, { type: 'OPENING', quantity: '1' }).expect(403);
    await move(manager, { type: 'CONSUMPTION', quantity: '1' }).expect(403);
    await move(accountant, { type: 'ADJUSTMENT', quantity: '-2' }).expect(400);
    await move(accountant, {
      type: 'ADJUSTMENT',
      quantity: '-2',
      note: 'counted 2 short',
      date: yesterday(),
    }).expect(201);
    await move(accountant, { type: 'CONSUMPTION', quantity: '-2' }).expect(400);
    await move(accountant, { type: 'PURCHASE', quantity: '2' }).expect(400);
    const statement = (
      await request(server())
        .get('/api/v1/admin/inventory/statement')
        .set(...kitchen)
        .expect(200)
    ).body as {
      rows: { nameEn: string; consumption: string }[];
    };
    expect(statement.rows.find((row) => row.nameEn === 'Chicken Roast')?.consumption).toBe('5.000');
  });
});

describe('purchases and creditors', () => {
  it('keeps the supplier due as Σ(total − paid) − payments and limits edits to the day', async () => {
    const supplier = (
      await request(server())
        .post('/api/v1/admin/suppliers')
        .set(...accountant)
        .send({ name: 'Karim Poultry', phone: '01811000111' })
        .expect(201)
    ).body as { id: string };
    const roast = await kit.prisma.inventoryItem.findUniqueOrThrow({
      where: { slug: 'chicken-roast' },
    });
    const purchase = (
      await request(server())
        .post('/api/v1/admin/purchases')
        .set(...accountant)
        .send({
          supplierId: supplier.id,
          category: 'CHICKEN',
          lines: [
            { itemId: roast.id, quantity: '20', unitCost: '42.50' },
            { description: 'বরফ', quantity: '1', unitCost: '150' },
          ],
          paidAmount: '400',
        })
        .expect(201)
    ).body as { id: string; total: string; due: string; editable: boolean };
    expect(purchase).toMatchObject({ total: '1000.00', due: '600.00', editable: true });
    const movements = await kit.prisma.stockMovement.findMany({
      where: { purchaseLine: { purchaseId: purchase.id } },
    });
    expect(movements.map((movement) => [movement.type, movement.quantity.toFixed(0)])).toEqual([
      ['PURCHASE', '20'],
    ]);

    await request(server())
      .post(`/api/v1/admin/suppliers/${supplier.id}/payments`)
      .set(...accountant)
      .send({ amount: '250', method: 'BKASH' })
      .expect(201);
    const ledger = (
      await request(server())
        .get(`/api/v1/admin/suppliers/${supplier.id}/ledger`)
        .set(...accountant)
        .expect(200)
    ).body as {
      supplier: { due: string };
      entries: { kind: string; balance: string }[];
    };
    expect(ledger.supplier.due).toBe('350.00');
    expect(ledger.entries.map((entry) => [entry.kind, entry.balance])).toEqual([
      ['purchase', '600.00'],
      ['payment', '350.00'],
    ]);
    await request(server())
      .delete(`/api/v1/admin/suppliers/${supplier.id}`)
      .set(...accountant)
      .expect(409);
    await request(server())
      .post('/api/v1/admin/purchases')
      .set(...accountant)
      .send({
        category: 'GROCERY',
        lines: [{ description: 'চাল', quantity: '10', unitCost: '70' }],
        paidAmount: '701',
      })
      .expect(422);

    const edited = (
      await request(server())
        .put(`/api/v1/admin/purchases/${purchase.id}`)
        .set(...accountant)
        .send({
          supplierId: supplier.id,
          category: 'CHICKEN',
          lines: [{ itemId: roast.id, quantity: '10', unitCost: '42.50' }],
          paidAmount: '425',
        })
        .expect(200)
    ).body as { total: string };
    expect(edited.total).toBe('425.00');
    expect(
      await kit.prisma.stockMovement.count({
        where: { purchaseLine: { purchaseId: purchase.id } },
      }),
    ).toBe(1);

    const old = (
      await request(server())
        .post('/api/v1/admin/purchases')
        .set(...accountant)
        .send({
          date: yesterday(),
          category: 'EGG',
          lines: [{ description: 'ডিম', quantity: '30', unitCost: '12' }],
          paidAmount: '360',
        })
        .expect(201)
    ).body as { id: string; editable: boolean };
    // Yesterday is inside the correction window; eight days back is closed.
    expect(old.editable).toBe(true);
    await request(server())
      .delete(`/api/v1/admin/purchases/${old.id}`)
      .set(...accountant)
      .expect(204);
    const closed = await request(server())
      .post('/api/v1/admin/purchases')
      .set(...accountant)
      .send({
        date: '2026-10-19',
        category: 'EGG',
        lines: [{ description: 'ডিম', quantity: '30', unitCost: '12' }],
        paidAmount: '360',
      })
      .expect(422);
    expect(closed.body).toMatchObject({
      details: [{ path: 'date', message: 'at most 7 days back' }],
    });
    await request(server())
      .post('/api/v1/admin/purchases')
      .set(...accountant)
      .send({
        category: 'FISH',
        lines: [{ description: 'রুই মাছ', quantity: '5', unitCost: '400' }],
        paidAmount: '1000',
      })
      .expect(422);
    await request(server())
      .get('/api/v1/admin/purchases')
      .set(...kitchen)
      .expect(403);

    const book = (
      await request(server())
        .get('/api/v1/admin/reports/cash-book')
        .set(...accountant)
        .expect(200)
    ).body as {
      out: { bazar: { total: string }; creditor: { total: string }; bkash: { total: string } };
    };
    expect(book.out).toMatchObject({
      bazar: { total: '425.00' },
      creditor: { total: '250.00' },
      bkash: { total: '0.00' },
    });
  });
});

describe('expenses', () => {
  it('posts recurring expenses once per day and never revives a skipped day', async () => {
    const recurring = (
      await request(server())
        .post('/api/v1/admin/expenses/recurring')
        .set(...accountant)
        .send({ category: 'GAS', amount: '200', frequency: 'DAILY', startDate: '2026-10-01' })
        .expect(201)
    ).body as { id: string };
    const post = (date: string) =>
      request(server())
        .post('/api/v1/admin/expenses/recurring/post')
        .query({ date })
        .set(...accountant)
        .expect(200);
    expect(((await post('2026-10-26')).body as { posted: number }).posted).toBeGreaterThanOrEqual(
      1,
    );
    expect((await post('2026-10-26')).body).toMatchObject({ posted: 0 });
    const posting = await kit.prisma.expense.findFirstOrThrow({
      where: { recurringExpenseId: recurring.id, date: new Date('2026-10-26T00:00:00Z') },
    });
    await request(server())
      .delete(`/api/v1/admin/expenses/${posting.id}`)
      .set(...accountant)
      .expect(204);
    expect((await post('2026-10-26')).body).toMatchObject({ posted: 0 });
    expect(
      await kit.prisma.expense.count({
        where: {
          recurringExpenseId: recurring.id,
          date: new Date('2026-10-26T00:00:00Z'),
          deletedAt: null,
        },
      }),
    ).toBe(0);

    const job = kit.app.get(AccountsQueue);
    expect(await job.run('recurring-expenses')).toMatch(/posted/);
    expect(
      await kit.prisma.expense.count({
        where: { recurringExpenseId: recurring.id, date: new Date(`${today()}T00:00:00Z`) },
      }),
    ).toBe(1);
    expect(await job.run('recurring-expenses')).toContain('0 posted');
    expect(await job.run('stock-snapshot')).toMatch(/items/);

    await request(server())
      .post('/api/v1/admin/expenses')
      .set(...accountant)
      .send({ category: 'TRANSPORT', amount: '350', method: 'CASH' })
      .expect(201);
    await request(server())
      .post('/api/v1/admin/expenses')
      .set(...manager)
      .send({ category: 'TRANSPORT', amount: '1' })
      .expect(403);
    const categories = (
      await request(server())
        .get('/api/v1/admin/expenses/categories')
        .set(...accountant)
        .expect(200)
    ).body as { code: string }[];
    expect(categories.map((category) => category.code).slice(0, 2)).toEqual([
      'MARKETING',
      'DAILY_COST',
    ]);
  });

  it('records rider payouts for the cash book', async () => {
    const rider = await kit.prisma.rider.findFirstOrThrow({ where: { name: 'Rifat' } });
    await request(server())
      .post('/api/v1/admin/rider-payouts')
      .set(...accountant)
      .send({ riderId: rider.id, date: DEMO_DAY, amount: '600' })
      .expect(201);
    const book = (
      await request(server())
        .get('/api/v1/admin/reports/cash-book')
        .query({ date: DEMO_DAY })
        .set(...accountant)
        .expect(200)
    ).body as {
      out: { rider: { lines: { label: string }[]; total: string } };
    };
    expect(book.out.rider).toMatchObject({ total: '600.00', lines: [{ label: 'Rifat' }] });
  });
});

describe('analytics', () => {
  it('agrees with the cash book for the demo day', async () => {
    const range = { from: DEMO_DAY, to: DEMO_DAY };
    const pl = (
      await request(server())
        .get('/api/v1/admin/reports/profit-loss')
        .query(range)
        .set(...manager)
        .expect(200)
    ).body as Record<string, unknown>;
    // Demo day: 40,570 in, chicken 6,800 bought, Marketing 3,000 + Daily Cost 5,050 spent, Rifat paid 600.
    expect(pl).toMatchObject({
      sales: '40570.00',
      deliveryCharges: '2570.00',
      foodSales: '38000.00',
      orders: DEMO_ORDERS.length,
      purchaseTotal: '6800.00',
      expenseTotal: '8050.00',
      riderPayouts: '600.00',
      grossProfit: '33770.00',
      netProfit: '25720.00',
    });
    const zones = (
      await request(server())
        .get('/api/v1/admin/reports/zones')
        .query(range)
        .set(...manager)
        .expect(200)
    ).body as {
      zones: { orders: number; sales: string }[];
    };
    expect(zones.zones.reduce((total, zone) => total + zone.orders, 0)).toBe(DEMO_ORDERS.length);
    expect(sum(zones.zones.map((zone) => zone.sales))).toBe('40570.00');
    const sales = (
      await request(server())
        .get('/api/v1/admin/reports/sales')
        .query(range)
        .set(...manager)
        .expect(200)
    ).body as {
      byItem: { revenue: string }[];
    };
    expect(sum(sales.byItem.map((item) => item.revenue))).toBe('38000.00');
    const riders = (
      await request(server())
        .get('/api/v1/admin/reports/riders')
        .query(range)
        .set(...manager)
        .expect(200)
    ).body as {
      riders: { delivered: number }[];
    };
    expect(riders.riders.reduce((total, rider) => total + rider.delivered, 0)).toBe(
      DEMO_ORDERS.length,
    );
    const dashboard = (
      await request(server())
        .get('/api/v1/admin/reports/dashboard')
        .set(...manager)
        .expect(200)
    ).body as {
      series: { date: string; sales: string }[];
      last30Days: Record<string, unknown>;
      dueOutstanding: string;
    };
    expect(dashboard.series).toHaveLength(30);
    expect(dashboard.series.find((point) => point.date === DEMO_DAY)?.sales).toBe('40570.00');
    expect(dashboard.last30Days).toMatchObject({
      delivered: 14,
      sales: '40570.00',
      averageOrderValue: '2897.86',
    });
    expect(dashboard.dueOutstanding).toBe('0.00');
    await request(server())
      .get('/api/v1/admin/reports/sales')
      .query({ from: '2025-10-01', to: DEMO_DAY })
      .set(...manager)
      .expect(400);
    await request(server())
      .get('/api/v1/admin/reports/profit-loss')
      .query({ from: '2026-10-26', to: '2026-10-25' })
      .set(...manager)
      .expect(400);
    await request(server())
      .get('/api/v1/admin/reports/dashboard')
      .set(...kitchen)
      .expect(403);
  });
});

describe('admin lifecycle of items, expenses and payouts', () => {
  it('manages stock items and the low-stock list', async () => {
    const item = (
      await request(server())
        .post('/api/v1/admin/inventory/items')
        .set(...accountant)
        .send({
          nameBn: 'সয়াবিন তেল',
          nameEn: 'Soybean Oil',
          unit: 'LITRE',
          unitCost: '180',
          reorderLevel: '5',
          category: 'GROCERY',
        })
        .expect(201)
    ).body as { id: string; slug: string };
    expect(item.slug).toBe('soybean-oil');
    await request(server())
      .post('/api/v1/admin/inventory/movements')
      .set(...accountant)
      .send({ itemId: item.id, type: 'OPENING', quantity: '3' })
      .expect(201);
    const low = (
      await request(server())
        .get('/api/v1/admin/inventory/low-stock')
        .set(...manager)
        .expect(200)
    ).body as { itemId: string }[];
    expect(low.map((row) => row.itemId)).toContain(item.id);
    await request(server())
      .patch(`/api/v1/admin/inventory/items/${item.id}`)
      .set(...accountant)
      .send({ reorderLevel: null, unitCost: '175.50' })
      .expect(200);
    expect(
      (
        await request(server())
          .get(`/api/v1/admin/inventory/items/${item.id}`)
          .set(...kitchen)
          .expect(200)
      ).body,
    ).toMatchObject({ reorderLevel: null, unitCost: '175.50' });
    const movements = (
      await request(server())
        .get('/api/v1/admin/inventory/movements')
        .query({ itemId: item.id })
        .set(...manager)
        .expect(200)
    ).body as unknown[];
    expect(movements).toHaveLength(1);
    await request(server())
      .delete(`/api/v1/admin/inventory/items/${item.id}`)
      .set(...accountant)
      .expect(409);
    await request(server())
      .post('/api/v1/admin/inventory/movements')
      .set(...accountant)
      .send({ itemId: item.id, type: 'ADJUSTMENT', quantity: '-3', note: 'returned to shop' })
      .expect(201);
    await request(server())
      .delete(`/api/v1/admin/inventory/items/${item.id}`)
      .set(...accountant)
      .expect(204);
    const afterRemoval = (
      await request(server())
        .get('/api/v1/admin/inventory/statement')
        .set(...accountant)
        .expect(200)
    ).body as { rows: { itemId: string; closing: string }[] };
    expect(afterRemoval.rows.find((row) => row.itemId === item.id)?.closing).toBe('0.000');

    // A past day keeps the cost frozen in its snapshot when the price changes later.
    const roast = await kit.prisma.inventoryItem.findUniqueOrThrow({
      where: { slug: 'chicken-roast' },
    });
    await request(server())
      .patch(`/api/v1/admin/inventory/items/${roast.id}`)
      .set(...accountant)
      .send({ unitCost: '45.00' })
      .expect(200);
    const past = (
      await request(server())
        .get('/api/v1/admin/inventory/statement')
        .query({ date: DEMO_DAY })
        .set(...accountant)
        .expect(200)
    ).body as { rows: { itemId: string; closingValue: string; unitCost: string }[] };
    expect(past.rows.find((row) => row.itemId === roast.id)).toMatchObject({
      unitCost: '42.50',
      closingValue: '4675.00',
    });
    await request(server())
      .patch(`/api/v1/admin/inventory/items/${roast.id}`)
      .set(...accountant)
      .send({ unitCost: '42.50' })
      .expect(200);
    const active = (
      await request(server())
        .get('/api/v1/admin/inventory/items')
        .query({ category: 'GROCERY' })
        .set(...manager)
        .expect(200)
    ).body as { id: string }[];
    expect(active.map((row) => row.id)).not.toContain(item.id);
    await request(server())
      .post('/api/v1/admin/inventory/items')
      .set(...manager)
      .send({ nameBn: 'x', nameEn: 'x', unit: 'KG', unitCost: '1', category: 'EGG' })
      .expect(403);
    await request(server())
      .post('/api/v1/admin/inventory/movements')
      .set(...accountant)
      .send({ itemId: item.id, type: 'OPENING', quantity: '1', date: '2099-01-01' })
      .expect(422);
  });

  it('edits expenses and payouts, posts monthly recurrences on their day and compares days to the target', async () => {
    const created = (
      await request(server())
        .post('/api/v1/admin/expenses')
        .set(...accountant)
        .send({ date: '2026-10-24', category: 'SNACKS', amount: '120' })
        .expect(201)
    ).body as { id: string };
    expect(
      (
        await request(server())
          .patch(`/api/v1/admin/expenses/${created.id}`)
          .set(...accountant)
          .send({ amount: '150', method: 'BKASH', category: 'UTILITIES' })
          .expect(200)
      ).body,
    ).toMatchObject({ amount: '150.00', method: 'BKASH' });
    expect(
      (
        await request(server())
          .get(`/api/v1/admin/expenses/${created.id}`)
          .set(...accountant)
          .expect(200)
      ).body,
    ).toMatchObject({ category: { code: 'UTILITIES' } });
    const listed = (
      await request(server())
        .get('/api/v1/admin/expenses')
        .query({ from: '2026-10-24', to: '2026-10-24', category: 'UTILITIES' })
        .set(...accountant)
        .expect(200)
    ).body as { data: { id: string }[] };
    expect(listed.data.map((row) => row.id)).toEqual([created.id]);

    const monthly = (
      await request(server())
        .post('/api/v1/admin/expenses/recurring')
        .set(...accountant)
        .send({
          category: 'UTILITIES',
          amount: '4000',
          frequency: 'MONTHLY',
          startDate: '2026-09-21',
          note: 'বিদ্যুৎ বিল',
        })
        .expect(201)
    ).body as { id: string };
    const post = async (date: string) =>
      (
        (
          await request(server())
            .post('/api/v1/admin/expenses/recurring/post')
            .query({ date })
            .set(...accountant)
            .expect(200)
        ).body as { posted: number }
      ).posted;
    await post('2026-10-22');
    expect(await kit.prisma.expense.count({ where: { recurringExpenseId: monthly.id } })).toBe(0);
    await post('2026-10-21');
    expect(await kit.prisma.expense.count({ where: { recurringExpenseId: monthly.id } })).toBe(1);
    const posting = await kit.prisma.expense.findFirstOrThrow({
      where: { recurringExpenseId: monthly.id },
    });
    await request(server())
      .patch(`/api/v1/admin/expenses/${posting.id}`)
      .set(...accountant)
      .send({ date: '2026-10-22' })
      .expect(422);
    await request(server())
      .post('/api/v1/admin/expenses')
      .set(...accountant)
      .send({ date: '2026-10-28', category: 'GAS', amount: '1' })
      .expect(422);
    await request(server())
      .patch(`/api/v1/admin/expenses/recurring/${monthly.id}`)
      .set(...accountant)
      .send({ endDate: '2026-01-01' })
      .expect(400);
    await request(server())
      .patch(`/api/v1/admin/expenses/recurring/${monthly.id}`)
      .set(...accountant)
      .send({ amount: '4500', endDate: '2026-12-31' })
      .expect(200);
    const all = (
      await request(server())
        .get('/api/v1/admin/expenses/recurring')
        .set(...accountant)
        .expect(200)
    ).body as { id: string; amount: string }[];
    expect(all.find((row) => row.id === monthly.id)?.amount).toBe('4500.00');
    await request(server())
      .delete(`/api/v1/admin/expenses/recurring/${monthly.id}`)
      .set(...accountant)
      .expect(204);
    await request(server())
      .post('/api/v1/admin/expenses/recurring')
      .set(...accountant)
      .send({
        category: 'GAS',
        amount: '1',
        frequency: 'DAILY',
        startDate: '2026-10-10',
        endDate: '2026-10-01',
      })
      .expect(400);

    const rider = await kit.prisma.rider.findFirstOrThrow({ where: { name: 'Rocky' } });
    const payout = (
      await request(server())
        .post('/api/v1/admin/rider-payouts')
        .set(...accountant)
        .send({ riderId: rider.id, date: '2026-10-24', amount: '300' })
        .expect(201)
    ).body as { id: string };
    await request(server())
      .patch(`/api/v1/admin/rider-payouts/${payout.id}`)
      .set(...accountant)
      .send({ amount: '350', note: 'বোনাস সহ' })
      .expect(200);
    const payouts = (
      await request(server())
        .get('/api/v1/admin/rider-payouts')
        .query({ riderId: rider.id, from: '2026-10-24', to: '2026-10-24' })
        .set(...accountant)
        .expect(200)
    ).body as { data: { amount: string }[] };
    expect(payouts.data.map((row) => row.amount)).toEqual(['350.00']);
    await request(server())
      .delete(`/api/v1/admin/rider-payouts/${payout.id}`)
      .set(...accountant)
      .expect(204);
    await request(server())
      .post('/api/v1/admin/rider-payouts')
      .set(...accountant)
      .send({ riderId: '00000000-0000-7000-8000-000000000000', amount: '1' })
      .expect(404);

    await kit.prisma.siteSetting.upsert({
      where: { key: 'accounts.dailySalesTarget' },
      create: { key: 'accounts.dailySalesTarget', value: '30000.00' },
      update: { value: '30000.00' },
    });
    const accounts = (
      await request(server())
        .get('/api/v1/admin/reports/daily-accounts')
        .query({ month: '2026-10' })
        .set(...accountant)
        .expect(200)
    ).body as {
      target: string;
      days: { date: string; metTarget: boolean | null }[];
    };
    expect(accounts.target).toBe('30000.00');
    expect(accounts.days.find((day) => day.date === DEMO_DAY)?.metTarget).toBe(true);
    expect(accounts.days.find((day) => day.date === '2026-10-24')?.metTarget).toBe(false);
    const book = await workbook('/api/v1/admin/reports/daily-accounts?month=2026-10&format=xlsx');
    expect(tab(book, '2026-10').rowCount).toBe(33);
    for (const path of [
      '/api/v1/admin/reports/daily-accounts?month=2026-10&format=pdf',
      `/api/v1/admin/reports/stock?date=${DEMO_DAY}&format=pdf`,
    ]) {
      const pdf = await request(server())
        .get(path)
        .set(...accountant)
        .expect(200);
      expect(pdf.headers['content-type']).toBe('application/pdf');
    }
  });

  it('renames suppliers, removes payments and lists purchases by filter', async () => {
    const supplier = (
      await request(server())
        .post('/api/v1/admin/suppliers')
        .set(...accountant)
        .send({ name: 'Rahim Store' })
        .expect(201)
    ).body as { id: string };
    await request(server())
      .patch(`/api/v1/admin/suppliers/${supplier.id}`)
      .set(...accountant)
      .send({ name: 'Rahim General Store', notes: 'চাল, ডাল' })
      .expect(200);
    const payment = (
      await request(server())
        .post(`/api/v1/admin/suppliers/${supplier.id}/payments`)
        .set(...accountant)
        .send({ amount: '100', method: 'CASH', date: yesterday() })
        .expect(201)
    ).body as { id: string };
    expect(
      (
        await request(server())
          .get(`/api/v1/admin/suppliers/${supplier.id}`)
          .set(...accountant)
          .expect(200)
      ).body,
    ).toMatchObject({ name: 'Rahim General Store', due: '-100.00' });
    await request(server())
      .delete(`/api/v1/admin/suppliers/${supplier.id}/payments/${payment.id}`)
      .set(...accountant)
      .expect(204);
    await request(server())
      .delete(`/api/v1/admin/suppliers/${supplier.id}`)
      .set(...accountant)
      .expect(204);
    const suppliers = (
      await request(server())
        .get('/api/v1/admin/suppliers')
        .set(...accountant)
        .expect(200)
    ).body as { id: string }[];
    expect(suppliers.map((row) => row.id)).not.toContain(supplier.id);

    const purchase = (
      await request(server())
        .post('/api/v1/admin/purchases')
        .set(...accountant)
        .send({
          category: 'PACKAGING',
          lines: [{ description: 'ডালার বাক্স', quantity: '50', unitCost: '12.35' }],
          paidAmount: '617.50',
          note: 'বাকিতে',
        })
        .expect(201)
    ).body as { id: string; total: string };
    expect(purchase.total).toBe('617.50');
    const listed = (
      await request(server())
        .get('/api/v1/admin/purchases')
        .query({ category: 'PACKAGING', from: today(), to: today() })
        .set(...accountant)
        .expect(200)
    ).body as { data: { id: string }[] };
    expect(listed.data.map((row) => row.id)).toEqual([purchase.id]);
    await request(server())
      .get(`/api/v1/admin/purchases/${purchase.id}`)
      .set(...accountant)
      .expect(200);
    await request(server())
      .delete(`/api/v1/admin/purchases/${purchase.id}`)
      .set(...accountant)
      .expect(204);
    await request(server())
      .get(`/api/v1/admin/purchases/${purchase.id}`)
      .set(...accountant)
      .expect(404);
    await request(server())
      .post('/api/v1/admin/purchases')
      .set(...accountant)
      .send({
        date: '2099-01-01',
        category: 'EGG',
        lines: [{ description: 'ডিম', quantity: '1', unitCost: '1' }],
        paidAmount: '0',
      })
      .expect(422);
  });
});

describe('reports over unusual rows', () => {
  it('handles set menus, event lines, refunds and an order without a rider', async () => {
    const day = '2026-10-23';
    const customer = await kit.prisma.customer.create({
      data: { phone: '01799999901', name: 'Imported' },
    });
    const setMenu = await kit.prisma.setMenu.findFirstOrThrow();
    const order = await kit.prisma.order.create({
      data: {
        orderNo: 'MCS-900001',
        customerId: customer.id,
        addressSnapshot: {
          zoneNameBn: null,
          zoneNameEn: null,
          addressLine: 'পুরনো খাতা থেকে',
          landmark: null,
        },
        contactName: 'Imported',
        contactPhone: customer.phone,
        source: 'ADMIN',
        status: 'DELIVERED',
        subtotal: '7000.00',
        discount: '0.00',
        deliveryCharge: '0.00',
        total: '7000.00',
        deliveredAt: new Date(`${day}T08:00:00+06:00`),
        items: {
          create: [
            {
              setMenuId: setMenu.id,
              nameBn: setMenu.nameBn,
              persons: 10,
              quantity: 10,
              unitPrice: '500.00',
              lineTotal: '5000.00',
            },
            {
              nameBn: 'অনুষ্ঠানের ক্যাটারিং',
              persons: 40,
              quantity: 1,
              unitPrice: '2000.00',
              lineTotal: '2000.00',
            },
          ],
        },
      },
    });
    const paid = await kit.prisma.payment.create({
      data: {
        orderId: order.id,
        method: 'CASH',
        amount: '7000.00',
        receivedAt: new Date(`${day}T08:00:00+06:00`),
      },
    });
    await kit.prisma.payment.create({
      data: {
        orderId: order.id,
        method: 'CASH',
        amount: '-500.00',
        refundOfId: paid.id,
        receivedAt: new Date(`${day}T09:00:00+06:00`),
      },
    });
    const book = (
      await request(server())
        .get('/api/v1/admin/reports/cash-book')
        .query({ date: day })
        .set(...accountant)
        .expect(200)
    ).body as {
      rows: {
        riderName: string | null;
        area: string | null;
        persons: number;
        cash: string;
        deliveryCharge: string;
      }[];
    };
    expect(book.rows).toEqual([
      expect.objectContaining({
        riderName: null,
        area: null,
        persons: 50,
        cash: '6500.00',
        deliveryCharge: '0.00',
      }),
    ]);
    const range = { from: day, to: day };
    const sales = (
      await request(server())
        .get('/api/v1/admin/reports/sales')
        .query(range)
        .set(...manager)
        .expect(200)
    ).body as {
      byCategory: { categoryBn: string; revenue: string }[];
    };
    expect(sales.byCategory.map((group) => group.categoryBn).sort()).toEqual([
      'অনুষ্ঠান',
      'সেট ম্যানু',
    ]);
    const zones = (
      await request(server())
        .get('/api/v1/admin/reports/zones')
        .query(range)
        .set(...manager)
        .expect(200)
    ).body as {
      zones: { zoneBn: string }[];
    };
    expect(zones.zones.map((zone) => zone.zoneBn)).toEqual(['—']);
    const riders = (
      await request(server())
        .get('/api/v1/admin/reports/riders')
        .query(range)
        .set(...manager)
        .expect(200)
    ).body as { riders: unknown[] };
    expect(riders.riders).toEqual([]);
    const dashboard = (
      await request(server())
        .get('/api/v1/admin/reports/dashboard')
        .set(...manager)
        .expect(200)
    ).body as {
      dueOutstanding: string;
    };
    expect(dashboard.dueOutstanding).toBe('500.00');
    const sheetBook = await workbook(`/api/v1/admin/reports/cash-book?date=${day}&format=xlsx`);
    expect(tab(sheetBook, '23.10.26').rowCount).toBe(3);
  });
});
