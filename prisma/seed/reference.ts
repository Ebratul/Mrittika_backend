import argon2 from 'argon2';
import { z } from 'zod';

import { ARGON2_OPTIONS } from '../../src/common/auth/argon2-options.js';
import {
  Prisma,
  type PrismaClient,
  ProductKind,
  UserRole,
} from '../../src/generated/prisma/client.js';
import { A_LA_CARTE_ITEMS, CATEGORIES, DALA_PERSONS, DALAS } from '../seed-data/catalog.js';
import { BUSINESS_PROFILE, ORDER_NO_COUNTER, PAGES, SITE_SETTINGS } from '../seed-data/content.js';
import { DELIVERY_ZONES, RIDERS } from '../seed-data/delivery.js';
import {
  EXPENSE_CATEGORIES,
  RECURRING_EXPENSES,
  RECURRING_START_DATE,
} from '../seed-data/expenses.js';
import { INVENTORY_ITEMS } from '../seed-data/inventory.js';
import { PROGRAM_MENUS, SET_MENUS } from '../seed-data/menus.js';
import {
  PLACEHOLDER_CONTENTS,
  PLACEHOLDER_DELIVERY_CHARGE,
  PLACEHOLDER_MIN_GUESTS,
  PLACEHOLDER_PRICE,
  PLACEHOLDER_SET_MIN_QTY,
  placeholderVariantPrice,
  toBanglaDigits,
} from '../seed-data/placeholders.js';
import { idFor } from './client.js';

export interface SeedAdmin {
  email: string;
  password: string;
}

const seedAdminEnv = z.object({
  SEED_ADMIN_EMAIL: z.email().transform((email) => email.toLowerCase()),
  SEED_ADMIN_PASSWORD: z.string().min(12),
});

export function readSeedAdmin(env: NodeJS.ProcessEnv): SeedAdmin {
  const parsed = seedAdminEnv.safeParse(env);
  if (!parsed.success) {
    // Zod messages name the key and the rule, never the value.
    throw new Error(
      `Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD (12+ characters):\n${z.prettifyError(parsed.error)}`,
    );
  }
  return { email: parsed.data.SEED_ADMIN_EMAIL, password: parsed.data.SEED_ADMIN_PASSWORD };
}

/**
 * Reference data every environment needs. Rows are created when their natural key is missing and never
 * updated, so a rerun cannot overwrite prices, passwords or texts edited in the admin.
 */
export async function seedReference(prisma: PrismaClient, admin: SeedAdmin): Promise<void> {
  await seedSuperAdmin(prisma, admin);
  await seedCatalog(prisma);
  await seedMenus(prisma);
  await seedDelivery(prisma);
  await seedInventory(prisma);
  await seedExpenses(prisma);
  await seedContent(prisma);
}

/** Only bootstraps the first SUPER_ADMIN: with a changed SEED_ADMIN_EMAIL a rerun must not add a second one. */
async function seedSuperAdmin(prisma: PrismaClient, admin: SeedAdmin): Promise<void> {
  const existing = await prisma.user.findFirst({
    where: { OR: [{ role: UserRole.SUPER_ADMIN }, { email: admin.email }] },
    select: { id: true },
  });
  if (existing) return;
  await prisma.user.create({
    data: {
      email: admin.email,
      passwordHash: await argon2.hash(admin.password, ARGON2_OPTIONS),
      name: 'Super Admin',
      role: UserRole.SUPER_ADMIN,
    },
  });
}

async function seedCatalog(prisma: PrismaClient): Promise<void> {
  for (const [sortOrder, category] of CATEGORIES.entries()) {
    await prisma.category.upsert({
      where: { slug: category.slug },
      create: { ...category, sortOrder },
      update: {},
    });
  }
  const categoryIds = new Map(
    (await prisma.category.findMany({ select: { id: true, slug: true } })).map((c) => [
      c.slug,
      c.id,
    ]),
  );

  for (const [sortOrder, dala] of DALAS.entries()) {
    // The SKUs also identify a seeded dala, so one whose slug was edited in the admin is not seeded again.
    const seeded = await prisma.productVariant.findFirst({
      where: { sku: { startsWith: `${dala.skuPrefix}-` } },
      select: { id: true },
    });
    if (seeded) continue;
    await prisma.product.upsert({
      where: { slug: dala.slug },
      create: {
        slug: dala.slug,
        nameBn: dala.nameBn,
        nameEn: dala.nameEn,
        kind: ProductKind.DALA,
        priceFrom: placeholderVariantPrice(Math.min(...DALA_PERSONS)),
        sortOrder,
        category: { connect: { id: idFor(categoryIds, 'dala') } },
        variants: {
          create: DALA_PERSONS.map((persons, index) => ({
            persons,
            labelBn: `${toBanglaDigits(persons)} জনের`,
            labelEn: `${String(persons)} persons`,
            price: placeholderVariantPrice(persons),
            sku: `${dala.skuPrefix}-${String(persons)}`,
            sortOrder: index,
          })),
        },
        components: { create: [{ ...PLACEHOLDER_CONTENTS, sortOrder: 0 }] },
      },
      update: {},
    });
  }

  for (const [sortOrder, item] of A_LA_CARTE_ITEMS.entries()) {
    await prisma.product.upsert({
      where: { slug: item.slug },
      create: {
        slug: item.slug,
        nameBn: item.nameBn,
        nameEn: item.nameEn,
        kind: ProductKind.ITEM,
        basePrice: PLACEHOLDER_PRICE,
        priceFrom: PLACEHOLDER_PRICE,
        sortOrder,
        category: { connect: { id: idFor(categoryIds, item.categorySlug) } },
      },
      update: {},
    });
  }
}

async function seedMenus(prisma: PrismaClient): Promise<void> {
  for (const [sortOrder, menu] of PROGRAM_MENUS.entries()) {
    await prisma.programMenu.upsert({
      where: { tier: menu.tier },
      create: {
        ...menu,
        perHeadPrice: PLACEHOLDER_PRICE,
        minGuests: PLACEHOLDER_MIN_GUESTS,
        sortOrder,
        items: { create: [{ ...PLACEHOLDER_CONTENTS, sortOrder: 0 }] },
      },
      update: {},
    });
  }
  for (const [sortOrder, menu] of SET_MENUS.entries()) {
    await prisma.setMenu.upsert({
      where: { slug: menu.slug },
      create: {
        ...menu,
        pricePerPerson: PLACEHOLDER_PRICE,
        minQty: PLACEHOLDER_SET_MIN_QTY,
        sortOrder,
        items: { create: [{ ...PLACEHOLDER_CONTENTS, sortOrder: 0 }] },
      },
      update: {},
    });
  }
}

async function seedDelivery(prisma: PrismaClient): Promise<void> {
  for (const [sortOrder, zone] of DELIVERY_ZONES.entries()) {
    await prisma.deliveryZone.upsert({
      where: { slug: zone.slug },
      create: { ...zone, suggestedCharge: PLACEHOLDER_DELIVERY_CHARGE, sortOrder },
      update: {},
    });
  }
  // Riders have no natural key until their phone numbers are added, so the name stands in.
  for (const name of RIDERS) {
    const existing = await prisma.rider.findFirst({ where: { name }, select: { id: true } });
    if (!existing) await prisma.rider.create({ data: { name } });
  }
}

async function seedInventory(prisma: PrismaClient): Promise<void> {
  for (const item of INVENTORY_ITEMS) {
    await prisma.inventoryItem.upsert({ where: { slug: item.slug }, create: item, update: {} });
  }
}

async function seedExpenses(prisma: PrismaClient): Promise<void> {
  for (const [sortOrder, category] of EXPENSE_CATEGORIES.entries()) {
    await prisma.expenseCategory.upsert({
      where: { code: category.code },
      create: { ...category, sortOrder },
      update: {},
    });
  }
  for (const recurring of RECURRING_EXPENSES) {
    const category = await prisma.expenseCategory.findUniqueOrThrow({
      where: { code: recurring.code },
      select: { id: true },
    });
    const existing = await prisma.recurringExpense.findFirst({
      where: { categoryId: category.id, frequency: recurring.frequency },
      select: { id: true },
    });
    if (existing) continue;
    await prisma.recurringExpense.create({
      data: {
        categoryId: category.id,
        amount: recurring.amount,
        frequency: recurring.frequency,
        startDate: new Date(RECURRING_START_DATE),
      },
    });
  }
}

async function seedContent(prisma: PrismaClient): Promise<void> {
  for (const page of PAGES) {
    await prisma.page.upsert({ where: { slug: page.slug }, create: page, update: {} });
  }
  await prisma.businessProfile.upsert({
    where: { singleton: true },
    create: BUSINESS_PROFILE,
    update: {},
  });
  for (const [key, value] of Object.entries(SITE_SETTINGS)) {
    await prisma.siteSetting.upsert({
      where: { key },
      create: { key, value: value ?? Prisma.JsonNull },
      update: {},
    });
  }
  await prisma.counter.upsert({
    where: { key: ORDER_NO_COUNTER },
    create: { key: ORDER_NO_COUNTER },
    update: {},
  });
}
