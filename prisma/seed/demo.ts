import {
  OrderSource,
  OrderStatus,
  PaymentStatus,
  Prisma,
  type PrismaClient,
  PurchaseCategory,
  StockMovementType,
} from '../../src/generated/prisma/client.js';
import { ORDER_NO_COUNTER } from '../seed-data/content.js';
import {
  DEMO_DAY,
  DEMO_NOTE,
  DEMO_ORDERS,
  DEMO_STOCK,
  demoCustomerPhone,
} from '../seed-data/demo.js';
import { toBanglaDigits } from '../seed-data/placeholders.js';
import { idFor } from './client.js';

const STATUS_PATH = [
  OrderStatus.PENDING_CONFIRMATION,
  OrderStatus.CONFIRMED,
  OrderStatus.PREPARING,
  OrderStatus.OUT_FOR_DELIVERY,
  OrderStatus.DELIVERED,
] as const;

/** An instant on the demo day, Chattogram time. */
function at(time: string): Date {
  return new Date(`${DEMO_DAY}T${time}:00+06:00`);
}

function minutesAfter(base: Date, minutes: number): Date {
  return new Date(base.getTime() + minutes * 60_000);
}

// An allowlist, not a production check: an unset, misspelt or "staging" NODE_ENV must not let fake orders
// into a real cash book.
const DEMO_ENVIRONMENTS: ReadonlySet<string> = new Set(['development', 'test']);

export function assertNotProduction(env: NodeJS.ProcessEnv): void {
  if (!DEMO_ENVIRONMENTS.has(env.NODE_ENV ?? '')) {
    throw new Error(
      'db:seed:demo runs only with NODE_ENV=development or test; it refuses production and anything else',
    );
  }
}

/** A database with real orders is someone's cash book, whatever NODE_ENV says. */
async function assertNoRealOrders(prisma: PrismaClient): Promise<void> {
  const realOrders = await prisma.order.count({
    where: { OR: [{ notes: null }, { notes: { not: DEMO_NOTE } }] },
  });
  if (realOrders > 0) {
    throw new Error(
      `db:seed:demo refuses to run: the database already has ${String(realOrders)} real orders`,
    );
  }
}

/**
 * One cash book day of delivered dala orders and one stock statement day, on top of the reference seed.
 * Rerunning finds the rows it created (order numbers, phones, the demo note) and adds nothing.
 */
export async function seedDemo(prisma: PrismaClient, env: NodeJS.ProcessEnv): Promise<void> {
  assertNotProduction(env);
  await assertNoRealOrders(prisma);
  await seedDemoOrders(prisma);
  await seedDemoStock(prisma);
  await seedDemoExpenses(prisma);
}

async function seedDemoOrders(prisma: PrismaClient): Promise<void> {
  const zones = await prisma.deliveryZone.findMany({
    select: { id: true, slug: true, nameBn: true, nameEn: true },
  });
  const zoneBySlug = new Map(zones.map((zone) => [zone.slug, zone]));
  // Newest first, so a later Map entry (the oldest rider) wins when two riders share a name.
  const riderIds = new Map(
    (
      await prisma.rider.findMany({
        select: { id: true, name: true },
        orderBy: { createdAt: 'desc' },
      })
    ).map((rider) => [rider.name, rider.id]),
  );

  for (const [index, row] of DEMO_ORDERS.entries()) {
    const zone = zoneBySlug.get(row.zoneSlug);
    if (!zone) throw new Error(`Seed data refers to unknown key "${row.zoneSlug}"`);
    const variant = await prisma.productVariant.findFirstOrThrow({
      where: { persons: row.persons, product: { slug: row.dalaSlug } },
      include: { product: { select: { id: true, nameBn: true, nameEn: true } } },
    });
    const phone = demoCustomerPhone(index);
    const customer = await prisma.customer.upsert({
      where: { phone },
      create: { phone, name: `ডেমো গ্রাহক ${toBanglaDigits(index + 1)}` },
      update: {},
    });

    const subtotal = variant.price;
    const deliveryCharge = new Prisma.Decimal(row.deliveryCharge);
    const total = subtotal.plus(deliveryCharge);
    const advance = row.advance ? new Prisma.Decimal(row.advance.amount) : new Prisma.Decimal(0);

    const createdAt = minutesAfter(at('09:00'), index * 10);
    const confirmedAt = minutesAfter(createdAt, 30);
    const deliveredAt = minutesAfter(at('12:30'), index * 20);
    const statusTimes = [
      createdAt,
      confirmedAt,
      minutesAfter(confirmedAt, 30),
      minutesAfter(deliveredAt, -45),
      deliveredAt,
    ];

    const payments: Prisma.PaymentCreateWithoutOrderInput[] = [];
    if (row.advance) {
      payments.push({
        method: row.advance.method,
        amount: advance,
        isAdvance: true,
        receivedAt: confirmedAt,
        note: DEMO_NOTE,
      });
    }
    payments.push({
      method: row.restMethod,
      amount: total.minus(advance),
      receivedAt: deliveredAt,
      note: DEMO_NOTE,
    });

    await prisma.order.upsert({
      where: { orderNo: `MCS-${String(index + 1).padStart(6, '0')}` },
      create: {
        orderNo: `MCS-${String(index + 1).padStart(6, '0')}`,
        customer: { connect: { id: customer.id } },
        zone: { connect: { id: zone.id } },
        rider: { connect: { id: idFor(riderIds, row.rider) } },
        addressSnapshot: {
          zoneNameBn: zone.nameBn,
          zoneNameEn: zone.nameEn,
          addressLine: `ডেমো ঠিকানা ${toBanglaDigits(index + 1)}`,
          landmark: null,
        },
        contactName: customer.name ?? phone,
        contactPhone: phone,
        scheduledAt: deliveredAt,
        notes: DEMO_NOTE,
        status: OrderStatus.DELIVERED,
        source: OrderSource.PHONE,
        subtotal,
        deliveryCharge,
        total,
        paymentStatus: PaymentStatus.PAID,
        confirmedAt,
        deliveredAt,
        createdAt,
        items: {
          create: [
            {
              product: { connect: { id: variant.product.id } },
              variant: { connect: { id: variant.id } },
              nameBn: variant.product.nameBn,
              nameEn: variant.product.nameEn,
              variantLabelBn: variant.labelBn,
              variantLabelEn: variant.labelEn,
              persons: variant.persons,
              quantity: 1,
              unitPrice: variant.price,
              lineTotal: variant.price,
            },
          ],
        },
        statusHistory: {
          create: STATUS_PATH.map((toStatus, step) => ({
            fromStatus: step === 0 ? null : STATUS_PATH[step - 1],
            toStatus,
            createdAt: statusTimes[step],
          })),
        },
        payments: { create: payments },
      },
      update: {},
    });
  }

  await prisma.$executeRaw`
    UPDATE "Counter" SET "value" = GREATEST("value", ${DEMO_ORDERS.length}) WHERE "key" = ${ORDER_NO_COUNTER}`;
}

async function seedDemoStock(prisma: PrismaClient): Promise<void> {
  const date = new Date(DEMO_DAY);
  const items = await prisma.inventoryItem.findMany({
    select: { id: true, slug: true, unitCost: true },
  });
  const itemBySlug = new Map(items.map((item) => [item.slug, item]));
  const item = (slug: string) => {
    const found = itemBySlug.get(slug);
    if (!found) throw new Error(`Seed data refers to unknown key "${slug}"`);
    return found;
  };

  for (const opening of DEMO_STOCK.openings) {
    const { id, unitCost } = item(opening.itemSlug);
    await createMovementOnce(prisma, {
      itemId: id,
      date,
      type: StockMovementType.OPENING,
      quantity: opening.quantity,
      unitCost,
      note: DEMO_NOTE,
    });
  }

  const roast = item(DEMO_STOCK.chickenRoast.itemSlug);
  const purchased = new Prisma.Decimal(DEMO_STOCK.chickenRoast.purchased);
  const lineTotal = purchased.times(roast.unitCost);
  const purchase = await prisma.purchase.findFirst({
    where: { date, note: DEMO_NOTE },
    select: { id: true },
  });
  if (!purchase) {
    await prisma.purchase.create({
      data: {
        date,
        category: PurchaseCategory.CHICKEN,
        total: lineTotal,
        paidAmount: lineTotal,
        note: DEMO_NOTE,
        lines: {
          create: [
            {
              itemId: roast.id,
              quantity: purchased,
              unitCost: roast.unitCost,
              lineTotal,
              stockMovement: {
                create: {
                  itemId: roast.id,
                  date,
                  type: StockMovementType.PURCHASE,
                  quantity: purchased,
                  unitCost: roast.unitCost,
                  note: DEMO_NOTE,
                },
              },
            },
          ],
        },
      },
    });
  }

  const consumed = new Prisma.Decimal(DEMO_STOCK.chickenRoast.consumed);
  await createMovementOnce(prisma, {
    itemId: roast.id,
    date,
    type: StockMovementType.CONSUMPTION,
    quantity: consumed.negated(),
    unitCost: roast.unitCost,
    note: DEMO_NOTE,
  });

  const opening = DEMO_STOCK.openings.find((row) => row.itemSlug === roast.slug)?.quantity ?? '0';
  await prisma.stockDaySnapshot.upsert({
    where: { itemId_date: { itemId: roast.id, date } },
    create: {
      itemId: roast.id,
      date,
      openingQty: opening,
      purchaseQty: purchased,
      consumptionQty: consumed,
      wasteQty: 0,
      adjustmentQty: 0,
      closingQty: DEMO_STOCK.chickenRoast.closing,
      unitCost: roast.unitCost,
    },
    update: {},
  });
}

async function createMovementOnce(
  prisma: PrismaClient,
  data: Prisma.StockMovementUncheckedCreateInput & { date: Date; type: StockMovementType },
): Promise<void> {
  const existing = await prisma.stockMovement.findFirst({
    where: { itemId: data.itemId, date: data.date, type: data.type, note: DEMO_NOTE },
    select: { id: true },
  });
  if (!existing) await prisma.stockMovement.create({ data });
}

/** The two recurring expenses as the daily job would post them. */
async function seedDemoExpenses(prisma: PrismaClient): Promise<void> {
  const date = new Date(DEMO_DAY);
  for (const recurring of await prisma.recurringExpense.findMany()) {
    const existing = await prisma.expense.findFirst({
      where: { recurringExpenseId: recurring.id, date },
      select: { id: true },
    });
    if (existing) continue;
    await prisma.expense.create({
      data: {
        date,
        categoryId: recurring.categoryId,
        amount: recurring.amount,
        recurringExpenseId: recurring.id,
        note: DEMO_NOTE,
      },
    });
  }
}
