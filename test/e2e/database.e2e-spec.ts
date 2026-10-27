import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createSeedClient } from '../../prisma/seed/client.js';
import { assertNotProduction, seedDemo } from '../../prisma/seed/demo.js';
import { readSeedAdmin, seedReference } from '../../prisma/seed/reference.js';
import { DEMO_DAY, DEMO_ORDERS } from '../../prisma/seed-data/demo.js';
import { Prisma, type PrismaClient } from '../../src/generated/prisma/client.js';
import {
  INCLUDE_DELETED,
  ONLY_DELETED,
  SOFT_DELETE_MODELS,
  softDeleteExtension,
} from '../../src/prisma/soft-delete.extension.js';

const ADMIN = { email: 'owner@example.com', password: 'seed-password-for-tests' };

let prisma: PrismaClient;
// Its own database, so other suites' rows cannot change the counts and the migrations start from empty.
const suiteDatabase = `schema_suite_${String(process.pid)}`;
let suiteUrl: string;

async function onServer(sql: string): Promise<void> {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    await client.query(sql);
  } finally {
    await client.end();
  }
}

beforeAll(async () => {
  await onServer(`DROP DATABASE IF EXISTS "${suiteDatabase}"`);
  await onServer(`CREATE DATABASE "${suiteDatabase}"`);
  const url = new URL(process.env.DATABASE_URL ?? '');
  url.pathname = `/${suiteDatabase}`;
  suiteUrl = url.toString();
  execFileSync('pnpm', ['exec', 'prisma', 'migrate', 'deploy'], {
    env: { ...process.env, DATABASE_URL: suiteUrl, PRISMA_HIDE_UPDATE_MESSAGE: '1' },
    stdio: 'pipe',
  });
  prisma = createSeedClient({ DATABASE_URL: suiteUrl });
});

afterAll(async () => {
  await prisma.$disconnect();
  await onServer(`DROP DATABASE IF EXISTS "${suiteDatabase}" WITH (FORCE)`);
});

async function tableCounts(): Promise<Record<string, number>> {
  const tables = await prisma.$queryRaw<{ table_name: string }[]>`
    SELECT table_name FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name <> '_prisma_migrations'
    ORDER BY table_name`;
  const counts: Record<string, number> = {};
  for (const { table_name } of tables) {
    const [row] = await prisma.$queryRawUnsafe<{ n: bigint }[]>(
      `SELECT count(*) AS n FROM "${table_name}"`,
    );
    counts[table_name] = Number(row?.n ?? 0);
  }
  return counts;
}

describe('migrations', () => {
  it('applied every migration on an empty Postgres 16', async () => {
    const [version] = await prisma.$queryRaw<{ server_version: string }[]>`SHOW server_version`;
    expect(version?.server_version).toMatch(/^16\./);
    const migrations = await prisma.$queryRaw<{ migration_name: string; finished: boolean }[]>`
      SELECT migration_name, finished_at IS NOT NULL AND rolled_back_at IS NULL AS finished
      FROM _prisma_migrations ORDER BY migration_name`;
    expect(migrations.map((m) => m.migration_name.replace(/^\d+_/, ''))).toEqual([
      'init_schema',
      'search_trgm',
      'check_constraints',
      'auth_hardening',
      'catalog_listing',
      'media_storage',
      'orders_checkout',
      'order_locale',
    ]);
    expect(migrations.every((m) => m.finished)).toBe(true);
  });

  it('leaves no drift between the migrated database and prisma/schema', () => {
    const run = () =>
      execFileSync(
        'pnpm',
        [
          'exec',
          'prisma',
          'migrate',
          'diff',
          '--from-config-datasource',
          '--to-schema',
          'prisma/schema',
          '--exit-code',
        ],
        {
          env: { ...process.env, DATABASE_URL: suiteUrl, PRISMA_HIDE_UPDATE_MESSAGE: '1' },
          stdio: 'pipe',
        },
      );
    expect(run).not.toThrow();
  });

  it('creates pg_trgm and the trigram search indexes', async () => {
    const extensions = await prisma.$queryRaw<{ extname: string }[]>`
      SELECT extname FROM pg_extension WHERE extname = 'pg_trgm'`;
    expect(extensions).toHaveLength(1);
    const indexes = await prisma.$queryRaw<{ indexname: string }[]>`
      SELECT indexname FROM pg_indexes
      WHERE schemaname = 'public' AND indexdef LIKE '%USING gin%gin_trgm_ops%' ORDER BY indexname`;
    expect(indexes.map((i) => i.indexname)).toEqual([
      'Customer_phone_trgm_idx',
      'Product_nameBn_trgm_idx',
      'Product_nameEn_trgm_idx',
    ]);
  });

  it('indexes every foreign key column', async () => {
    const unindexed = await prisma.$queryRaw<{ fk: string }[]>`
      SELECT c.conname AS fk
      FROM pg_constraint c
      WHERE c.contype = 'f' AND c.connamespace = 'public'::regnamespace
        AND NOT EXISTS (
          SELECT 1 FROM pg_index i
          WHERE i.indrelid = c.conrelid AND i.indkey[0] = c.conkey[1] AND i.indpred IS NULL
        )`;
    expect(unindexed).toEqual([]);
  });

  it('lists exactly the tables with deletedAt as soft-deletable', async () => {
    const tables = await prisma.$queryRaw<{ table_name: string }[]>`
      SELECT table_name FROM information_schema.columns
      WHERE table_schema = 'public' AND column_name = 'deletedAt' ORDER BY table_name`;
    expect(tables.map((t) => t.table_name)).toEqual([...SOFT_DELETE_MODELS].sort());
  });
  it('documents every model in docs/DATABASE_SCHEMA.md and its ERD', () => {
    const doc = readFileSync('docs/DATABASE_SCHEMA.md', 'utf8');
    const erd = doc.slice(doc.indexOf('```mermaid'));
    const missing = Object.values(Prisma.ModelName).filter(
      (model) => !doc.includes(`| \`${model}\``) || !erd.includes(`  ${model} {`),
    );
    expect(missing).toEqual([]);
  });
});

describe('reference seed', () => {
  it('needs an admin email and a 12+ character password, and never echoes the password', () => {
    expect(() => readSeedAdmin({})).toThrow(/SEED_ADMIN_EMAIL/);
    let message = '';
    try {
      readSeedAdmin({ SEED_ADMIN_EMAIL: 'a@b.co', SEED_ADMIN_PASSWORD: 'short-pw' });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toMatch(/SEED_ADMIN_PASSWORD/);
    expect(message).not.toContain('short-pw');
    expect(
      readSeedAdmin({ SEED_ADMIN_EMAIL: 'Owner@Example.com', SEED_ADMIN_PASSWORD: ADMIN.password }),
    ).toEqual(ADMIN);
  });

  it('is idempotent, never resets the admin password and never adds a second SUPER_ADMIN', async () => {
    await seedReference(prisma, ADMIN);
    const first = await tableCounts();
    const { passwordHash } = await prisma.user.findUniqueOrThrow({ where: { email: ADMIN.email } });

    await seedReference(prisma, { ...ADMIN, password: 'a-different-password' });

    expect(await tableCounts()).toEqual(first);
    const admin = await prisma.user.findUniqueOrThrow({ where: { email: ADMIN.email } });
    expect(admin.passwordHash).toBe(passwordHash);
    expect(admin.passwordHash).toMatch(/^\$argon2id\$/);
    expect(admin.role).toBe('SUPER_ADMIN');

    await seedReference(prisma, { email: 'someone-else@example.com', password: ADMIN.password });
    expect(await prisma.user.count({ where: { role: 'SUPER_ADMIN' } })).toBe(1);
  });

  it('seeds six dala products with variants for 2, 3, 4, 6, 8 and 10 persons', async () => {
    const dalas = await prisma.product.findMany({
      where: { kind: 'DALA' },
      include: { variants: true },
    });
    expect(dalas).toHaveLength(6);
    for (const dala of dalas) {
      expect(dala.variants.map((v) => v.persons).sort((a, b) => a - b)).toEqual([
        2, 3, 4, 6, 8, 10,
      ]);
    }
    const sixPersons = dalas[0]?.variants.find((v) => v.persons === 6);
    expect(sixPersons?.labelBn).toBe('৬ জনের');
    expect(sixPersons?.price.toFixed(2)).toBe('3000.00');
  });

  it('seeds zones, riders without phones, inventory costs, expenses and the order counter', async () => {
    expect(await prisma.deliveryZone.count()).toBe(14);
    expect(
      await prisma.rider.findMany({
        select: { name: true, phone: true },
        orderBy: { name: 'asc' },
      }),
    ).toEqual([
      { name: 'Ariyan', phone: null },
      { name: 'Irfan', phone: null },
      { name: 'Rifat', phone: null },
      { name: 'Rocky', phone: null },
    ]);
    const roast = await prisma.inventoryItem.findUniqueOrThrow({
      where: { slug: 'chicken-roast' },
    });
    expect([roast.unit, roast.unitCost.toFixed(2)]).toEqual(['PCS', '42.50']);
    const recurring = await prisma.recurringExpense.findMany({ include: { category: true } });
    expect(
      Object.fromEntries(recurring.map((r) => [r.category.code, r.amount.toFixed(2)])),
    ).toEqual({
      MARKETING: '3000.00',
      DAILY_COST: '5050.00',
    });
    expect(await prisma.expenseCategory.count()).toBe(8);
    expect(await prisma.page.count()).toBe(3);
    expect(await prisma.businessProfile.count()).toBe(1);
  });
});

describe('constraints', () => {
  async function dalaId(): Promise<string> {
    return (await prisma.product.findUniqueOrThrow({ where: { slug: 'beef-shahi-dala' } })).id;
  }

  it('rejects a duplicate customer phone', async () => {
    await prisma.customer.create({ data: { phone: '01900000001' } });
    await expect(prisma.customer.create({ data: { phone: '01900000001' } })).rejects.toThrow(
      /Customer_phone_key/,
    );
  });

  it('rejects a malformed customer phone', async () => {
    await expect(prisma.customer.create({ data: { phone: '0170000000' } })).rejects.toThrow(
      /Customer_phone_format_check/,
    );
  });

  it('rejects a second variant for the same person count', async () => {
    await expect(
      prisma.productVariant.create({
        data: {
          productId: await dalaId(),
          persons: 2,
          labelBn: '২ জনের',
          price: '1.00',
          sku: 'TEST-DUP-2',
        },
      }),
    ).rejects.toThrow(/ProductVariant_productId_persons_key/);
  });

  it('rejects persons = 5', async () => {
    const product = await prisma.product.create({
      data: {
        slug: 'test-persons-dala',
        nameBn: 'টেস্ট ডালা',
        kind: 'DALA',
        category: { connect: { slug: 'dala' } },
      },
    });
    await expect(
      prisma.productVariant.create({
        data: {
          productId: product.id,
          persons: 5,
          labelBn: '৫ জনের',
          price: '1.00',
          sku: 'TEST-5',
        },
      }),
    ).rejects.toThrow(/ProductVariant_persons_check/);
  });

  it('rejects a negative price', async () => {
    await expect(
      prisma.productVariant.updateMany({
        where: { sku: 'DALA-BEEF-SHAHI-2' },
        data: { price: '-1.00' },
      }),
    ).rejects.toThrow(/ProductVariant_price_check/);
    await expect(
      prisma.product.update({ where: { slug: 'chicken-roast' }, data: { basePrice: '-0.01' } }),
    ).rejects.toThrow(/Product_basePrice_check/);
  });

  it('rejects a rating of 6', async () => {
    await expect(
      prisma.review.create({ data: { name: 'Test', rating: 6, text: 'ভালো' } }),
    ).rejects.toThrow(/Review_rating_check/);
    await expect(
      prisma.review.create({ data: { name: 'Test', rating: 0, text: 'ভালো' } }),
    ).rejects.toThrow(/Review_rating_check/);
  });

  it('keeps order totals consistent and requires a delivery charge before confirmation', async () => {
    const customer = await prisma.customer.create({ data: { phone: '01900000002' } });
    const base = {
      customerId: customer.id,
      addressSnapshot: {},
      contactName: 'Test',
      contactPhone: customer.phone,
      source: 'WEB' as const,
      subtotal: '1000.00',
    };
    await expect(
      prisma.order.create({
        data: { ...base, orderNo: 'TEST-1', deliveryCharge: '150.00', total: '1000.00' },
      }),
    ).rejects.toThrow(/Order_total_formula_check/);
    await expect(
      prisma.order.create({
        data: { ...base, orderNo: 'TEST-2', status: 'CONFIRMED', total: '1000.00' },
      }),
    ).rejects.toThrow(/Order_deliveryCharge_set_check/);
    const pending = await prisma.order.create({
      data: { ...base, orderNo: 'TEST-3', total: '1000.00' },
    });
    expect(pending.deliveryCharge).toBeNull();
    await prisma.order.delete({ where: { id: pending.id } });
  });

  it('rejects malformed order contact and OTP phone numbers', async () => {
    const customer = await prisma.customer.findUniqueOrThrow({ where: { phone: '01900000002' } });
    await expect(
      prisma.order.create({
        data: {
          orderNo: 'TEST-4',
          customerId: customer.id,
          addressSnapshot: {},
          contactName: 'Test',
          contactPhone: '+8801900000002',
          source: 'WEB',
          subtotal: '0.00',
          total: '0.00',
        },
      }),
    ).rejects.toThrow(/Order_contactPhone_format_check/);
    await expect(
      prisma.otpCode.create({
        data: { phone: '1234', codeHash: 'x', purpose: 'LOGIN', expiresAt: new Date() },
      }),
    ).rejects.toThrow(/OtpCode_phone_format_check/);
  });
});

describe('soft delete extension', () => {
  it('hides soft-deleted rows by default and returns them when asked', async () => {
    const db = prisma.$extends(softDeleteExtension);
    const live = await db.category.create({
      data: { slug: 'test-live', nameBn: 'চালু', type: 'SEASONAL' },
    });
    const removed = await db.category.create({
      data: { slug: 'test-removed', nameBn: 'মুছে ফেলা', type: 'SEASONAL', deletedAt: new Date() },
    });

    const visible = await db.category.findMany({ where: { type: 'SEASONAL' } });
    expect(visible.map((c) => c.id)).toEqual([live.id]);
    expect(await db.category.findUnique({ where: { slug: removed.slug } })).toBeNull();
    expect(await db.category.count({ where: { type: 'SEASONAL' } })).toBe(1);

    const everything = await db.category.findMany({
      where: { ...INCLUDE_DELETED, type: 'SEASONAL' },
    });
    expect(everything.map((c) => c.id).sort()).toEqual([live.id, removed.id].sort());
    const onlyRemoved = await db.category.findMany({
      where: { ...ONLY_DELETED, type: 'SEASONAL' },
    });
    expect(onlyRemoved.map((c) => c.id)).toEqual([removed.id]);
  });
});

describe('demo seed', () => {
  const dayStart = new Date(`${DEMO_DAY}T00:00:00+06:00`);
  const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);

  it('runs only in development and test', async () => {
    for (const NODE_ENV of ['production', 'staging', 'Production', undefined]) {
      expect(() => {
        assertNotProduction({ NODE_ENV });
      }).toThrow(/refuses production/);
    }
    expect(() => {
      assertNotProduction({ NODE_ENV: 'development' });
    }).not.toThrow();
    await expect(seedDemo(prisma, { NODE_ENV: 'production' })).rejects.toThrow(
      /refuses production/,
    );
    expect(await prisma.order.count({ where: { notes: 'demo-seed' } })).toBe(0);
  });

  it('refuses a database that already has real orders', async () => {
    const customer = await prisma.customer.findUniqueOrThrow({ where: { phone: '01900000001' } });
    const real = await prisma.order.create({
      data: {
        orderNo: 'TEST-REAL',
        customerId: customer.id,
        addressSnapshot: {},
        contactName: 'Real',
        contactPhone: customer.phone,
        source: 'PHONE',
        subtotal: '500.00',
        total: '500.00',
      },
    });
    await expect(seedDemo(prisma, { NODE_ENV: 'test' })).rejects.toThrow(/1 real orders/);
    expect(await prisma.order.count({ where: { notes: 'demo-seed' } })).toBe(0);
    await prisma.order.delete({ where: { id: real.id } });
  });

  it('is idempotent', async () => {
    await seedDemo(prisma, { NODE_ENV: 'test' });
    const first = await tableCounts();
    await seedDemo(prisma, { NODE_ENV: 'test' });
    expect(await tableCounts()).toEqual(first);
    expect(await prisma.order.count({ where: { notes: 'demo-seed' } })).toBe(DEMO_ORDERS.length);
  });

  it('matches the cash book totals per payment method for the day', async () => {
    const byMethod = await prisma.payment.groupBy({
      by: ['method'],
      where: { receivedAt: { gte: dayStart, lt: dayEnd } },
      _sum: { amount: true },
      orderBy: { method: 'asc' },
    });
    const totals = Object.fromEntries(
      byMethod.map((row) => [row.method, row._sum.amount?.toFixed(2)]),
    );
    // Placeholder prices (persons × ৳500) plus the demo delivery charges, worked out by hand.
    expect(totals).toEqual({
      CASH: '24230.00',
      BKASH: '7990.00',
      NAGAD: '6350.00',
      BANK: '2000.00',
    });

    const orders = await prisma.order.aggregate({
      where: { deliveredAt: { gte: dayStart, lt: dayEnd } },
      _sum: { total: true, deliveryCharge: true },
    });
    expect(orders._sum.total?.toFixed(2)).toBe('40570.00');
    expect(orders._sum.deliveryCharge?.toFixed(2)).toBe('2570.00');
    const advances = await prisma.payment.aggregate({
      where: { isAdvance: true, receivedAt: { gte: dayStart, lt: dayEnd } },
      _sum: { amount: true },
    });
    expect(advances._sum.amount?.toFixed(2)).toBe('5000.00');
  });

  it('closes Chicken Roast at 13 + 160 − 63 = 110 pieces worth ৳4,675.00', async () => {
    const roast = await prisma.inventoryItem.findUniqueOrThrow({
      where: { slug: 'chicken-roast' },
    });
    const moved = await prisma.stockMovement.aggregate({
      where: { itemId: roast.id, date: { lte: new Date(DEMO_DAY) } },
      _sum: { quantity: true },
    });
    const closing = moved._sum.quantity ?? new Prisma.Decimal(0);
    expect(closing.toFixed(3)).toBe('110.000');
    expect(closing.times(roast.unitCost).toFixed(2)).toBe('4675.00');

    const snapshot = await prisma.stockDaySnapshot.findUniqueOrThrow({
      where: { itemId_date: { itemId: roast.id, date: new Date(DEMO_DAY) } },
    });
    expect(
      [snapshot.openingQty, snapshot.purchaseQty, snapshot.consumptionQty, snapshot.closingQty].map(
        (q) => q.toFixed(0),
      ),
    ).toEqual(['13', '160', '63', '110']);
  });
});

describe('decimal precision', () => {
  it('round-trips 42.50 × 110 = 4675.00 exactly in Postgres and in Prisma.Decimal', async () => {
    const [row] = await prisma.$queryRaw<{ value: Prisma.Decimal }[]>`
      SELECT (CAST('42.50' AS numeric(12,2)) * CAST('110.000' AS numeric(12,3)))::numeric(12,2) AS value`;
    expect(row?.value.toFixed(2)).toBe('4675.00');
    expect(new Prisma.Decimal('42.50').times('110').toFixed(2)).toBe('4675.00');

    const item = await prisma.inventoryItem.findUniqueOrThrow({ where: { slug: 'chini-gura' } });
    const stored = await prisma.stockMovement.create({
      data: {
        itemId: item.id,
        date: new Date('2026-10-26'),
        type: 'ADJUSTMENT',
        quantity: '1.005',
        unitCost: '1000.00',
      },
    });
    expect(stored.quantity.toString()).toBe('1.005');
    expect(stored.quantity.times(stored.unitCost).toFixed(2)).toBe('1005.00');
    // The same product in JS numbers drifts below 1005, which is why money never becomes a number.
    expect(Number(stored.quantity) * Number(stored.unitCost)).toBeLessThan(1005);
  });
});
