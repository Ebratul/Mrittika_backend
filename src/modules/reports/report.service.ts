import { Injectable } from '@nestjs/common';

import { toBanglaDigits } from '../../common/i18n/digits.js';
import { Clock } from '../../common/time/clock.js';
import {
  dateColumn,
  dayOf,
  daysOfMonth,
  dhakaDate,
  dhakaDayRange,
  dhakaMonthRange,
  nextDay,
} from '../../common/time/dhaka.js';
import {
  ExpenseCategoryCode,
  type OrderItem,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  Prisma,
  PurchaseCategory,
} from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { SettingsService } from '../content/settings.service.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { readAddress } from '../orders/order.mappers.js';
import { orderTotal } from '../orders/order-money.js';
import type {
  CashBookDto,
  CashBookRow,
  DailyAccountsDto,
  DashboardDto,
  ProfitLossDto,
  RangeQuery,
  RiderReportDto,
  SalesReportDto,
  ZoneReportDto,
} from './report.interface.js';
import { linePersons } from './report-math.js';

type Decimal = Prisma.Decimal;

const ZERO = new Prisma.Decimal(0);
const DAY_MS = 24 * 60 * 60_000;
const PURCHASE_CATEGORIES = Object.values(PurchaseCategory);
const EXPENSE_CODES = Object.values(ExpenseCategoryCode);

const sum = (values: readonly Decimal[]) =>
  values.reduce((total, value) => total.plus(value), ZERO);
const fixed = (value: Decimal) => value.toFixed(2);

function foodDetails(items: readonly OrderItem[]): string {
  return items
    .map(
      (item) =>
        `${item.nameBn}${item.variantLabelBn ? ` (${item.variantLabelBn})` : ''} × ${toBanglaDigits(item.quantity)}`,
    )
    .join(', ');
}

function zeroRecord<K extends string>(keys: readonly K[]): Record<K, Decimal> {
  return Object.fromEntries(keys.map((key) => [key, ZERO])) as Record<K, Decimal>;
}

function fixedRecord<K extends string>(record: Record<K, Decimal>): Record<K, string> {
  return Object.fromEntries(
    Object.entries<Decimal>(record).map(([key, value]) => [key, fixed(value)]),
  ) as Record<K, string>;
}

/** [start of from, end of to) in Dhaka days, for instants such as deliveredAt. */
function instantRange(from: string, to: string) {
  return { gte: dhakaDayRange(from).start, lt: dhakaDayRange(to).end };
}

function columnRange(from: string, to: string) {
  return { gte: dateColumn(from), lte: dateColumn(to) };
}

const DELIVERED_INCLUDE = {
  rider: { select: { id: true, name: true } },
  items: { orderBy: { createdAt: 'asc' } },
  payments: { where: { deletedAt: null } },
} as const;
type DeliveredRow = Prisma.OrderGetPayload<{ include: typeof DELIVERED_INCLUDE }>;

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly inventory: InventoryService,
    private readonly clock: Clock,
  ) {}

  today(): string {
    return dhakaDate(this.clock.now());
  }

  currentMonth(): string {
    return this.today().slice(0, 7);
  }

  private delivered(from: string, to: string): Promise<DeliveredRow[]> {
    return this.prisma.order.findMany({
      where: { status: OrderStatus.DELIVERED, deliveredAt: instantRange(from, to) },
      include: DELIVERED_INCLUDE,
      orderBy: { deliveredAt: 'asc' },
    });
  }

  /** The Daily Cash Book (business-rules §4.1): orders delivered on the day, money in by method, money out. */
  async cashBook(day: string): Promise<CashBookDto> {
    const column = dateColumn(day);
    const [orders, payouts, purchases, supplierPayments, bkashExpenses] = await Promise.all([
      this.delivered(day, day),
      this.prisma.db.riderPayout.findMany({
        where: { date: column },
        include: { rider: { select: { name: true } } },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.db.purchase.findMany({ where: { date: column }, orderBy: { createdAt: 'asc' } }),
      this.prisma.db.supplierPayment.findMany({
        where: { date: column },
        include: { supplier: { select: { name: true } } },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.db.expense.findMany({
        where: { date: column, method: PaymentMethod.BKASH },
        include: { category: true },
        orderBy: { createdAt: 'asc' },
      }),
    ]);
    const rows: CashBookRow[] = orders.map((order) => {
      const by = (method: PaymentMethod) =>
        sum(
          order.payments
            .filter((payment) => payment.method === method)
            .map((payment) => payment.amount),
        );
      return {
        riderName: order.rider?.name ?? null,
        status: order.status,
        paymentStatus: order.paymentStatus,
        area: readAddress(order.addressSnapshot).zoneNameBn,
        phone: order.contactPhone,
        orderNo: order.orderNo,
        foodDetails: foodDetails(order.items),
        persons: order.items.reduce((total, item) => total + linePersons(item), 0),
        cash: fixed(by(PaymentMethod.CASH)),
        bkash: fixed(by(PaymentMethod.BKASH)),
        bank: fixed(by(PaymentMethod.BANK)),
        nagad: fixed(by(PaymentMethod.NAGAD)),
        advance: fixed(
          sum(
            order.payments.filter((payment) => payment.isAdvance).map((payment) => payment.amount),
          ),
        ),
        deliveryCharge: fixed(order.deliveryCharge ?? ZERO),
      };
    });
    const columnTotal = (key: 'cash' | 'bkash' | 'bank' | 'nagad' | 'advance' | 'deliveryCharge') =>
      sum(rows.map((row) => new Prisma.Decimal(row[key])));
    const block = (lines: { label: string; amount: Decimal }[]) => ({
      lines: lines.map((line) => ({ label: line.label, amount: fixed(line.amount) })),
      total: fixed(sum(lines.map((line) => line.amount))),
    });
    const bazar = purchases.filter((purchase) => purchase.paidAmount.gt(0));
    return {
      date: day,
      rows,
      totals: {
        persons: rows.reduce((total, row) => total + row.persons, 0),
        cash: fixed(columnTotal('cash')),
        bkash: fixed(columnTotal('bkash')),
        bank: fixed(columnTotal('bank')),
        nagad: fixed(columnTotal('nagad')),
        advance: fixed(columnTotal('advance')),
        deliveryCharge: fixed(columnTotal('deliveryCharge')),
        received: fixed(
          columnTotal('cash')
            .plus(columnTotal('bkash'))
            .plus(columnTotal('bank'))
            .plus(columnTotal('nagad')),
        ),
      },
      out: {
        rider: block(
          payouts.map((payout) => ({ label: payout.rider.name, amount: payout.amount })),
        ),
        bazar: block(
          bazar.map((purchase) => ({ label: purchase.category, amount: purchase.paidAmount })),
        ),
        creditor: block(
          supplierPayments.map((payment) => ({
            label: payment.supplier.name,
            amount: payment.amount,
          })),
        ),
        // bKash spent on what the other blocks do not list already (supplier payments are under Creditor).
        bkash: block(
          bkashExpenses.map((expense) => ({
            label: expense.category.nameBn,
            amount: expense.amount,
          })),
        ),
      },
    };
  }

  /** Daily Accounts for a month (business-rules §4.2), one row per day plus totals. */
  async dailyAccounts(month: string): Promise<DailyAccountsDto> {
    const days = daysOfMonth(month);
    const first = days[0] ?? `${month}-01`;
    const last = days.at(-1) ?? first;
    const range = dhakaMonthRange(month);
    const [orders, purchases, expenses, payouts, settings] = await Promise.all([
      this.prisma.order.findMany({
        where: { status: OrderStatus.DELIVERED, deliveredAt: { gte: range.start, lt: range.end } },
        select: {
          deliveredAt: true,
          subtotal: true,
          discount: true,
          deliveryCharge: true,
          items: { select: { persons: true, quantity: true, variantId: true } },
        },
      }),
      this.prisma.db.purchase.findMany({
        where: { date: columnRange(first, last) },
        select: { date: true, category: true, total: true },
      }),
      this.prisma.db.expense.findMany({
        where: { date: columnRange(first, last) },
        select: { date: true, amount: true, category: { select: { code: true } } },
      }),
      this.prisma.db.riderPayout.findMany({
        where: { date: columnRange(first, last) },
        select: { date: true, amount: true },
      }),
      this.settings.values(['accounts.dailySalesTarget']),
    ]);
    const target = settings['accounts.dailySalesTarget'];
    const targetValue = typeof target === 'string' ? new Prisma.Decimal(target) : null;

    const blank = () => ({
      sale: ZERO,
      deliveryCharge: ZERO,
      persons: 0,
      purchases: zeroRecord(PURCHASE_CATEGORIES),
      expenses: zeroRecord(EXPENSE_CODES),
      riderPayouts: ZERO,
    });
    const byDay = new Map(days.map((day) => [day, blank()]));
    const totals = blank();
    for (const order of orders) {
      if (!order.deliveredAt) continue;
      const entry = byDay.get(dhakaDate(order.deliveredAt));
      if (!entry) continue;
      const total = orderTotal(order.subtotal, order.discount, order.deliveryCharge);
      const persons = order.items.reduce((count, item) => count + linePersons(item), 0);
      for (const bucket of [entry, totals]) {
        bucket.sale = bucket.sale.plus(total);
        bucket.deliveryCharge = bucket.deliveryCharge.plus(order.deliveryCharge ?? ZERO);
        bucket.persons += persons;
      }
    }
    for (const purchase of purchases) {
      const entry = byDay.get(dayOf(purchase.date));
      if (!entry) continue;
      entry.purchases[purchase.category] = entry.purchases[purchase.category].plus(purchase.total);
      totals.purchases[purchase.category] = totals.purchases[purchase.category].plus(
        purchase.total,
      );
    }
    for (const expense of expenses) {
      const entry = byDay.get(dayOf(expense.date));
      if (!entry) continue;
      const code = expense.category.code;
      entry.expenses[code] = entry.expenses[code].plus(expense.amount);
      totals.expenses[code] = totals.expenses[code].plus(expense.amount);
    }
    for (const payout of payouts) {
      const entry = byDay.get(dayOf(payout.date));
      if (!entry) continue;
      entry.riderPayouts = entry.riderPayouts.plus(payout.amount);
      totals.riderPayouts = totals.riderPayouts.plus(payout.amount);
    }
    const finish = (entry: ReturnType<typeof blank>) => {
      const purchaseTotal = sum(Object.values<Decimal>(entry.purchases));
      const expenseTotal = sum(Object.values<Decimal>(entry.expenses));
      return {
        sale: fixed(entry.sale),
        deliveryCharge: fixed(entry.deliveryCharge),
        persons: entry.persons,
        purchases: fixedRecord(entry.purchases),
        purchaseTotal: fixed(purchaseTotal),
        expenses: fixedRecord(entry.expenses),
        expenseTotal: fixed(expenseTotal),
        riderPayouts: fixed(entry.riderPayouts),
        net: fixed(entry.sale.minus(purchaseTotal).minus(expenseTotal)),
      };
    };
    return {
      month,
      target: targetValue ? fixed(targetValue) : null,
      days: days.map((day) => {
        const entry = byDay.get(day) ?? blank();
        return {
          date: day,
          ...finish(entry),
          metTarget: targetValue ? entry.sale.gte(targetValue) : null,
        };
      }),
      totals: finish(totals),
    };
  }

  async profitLoss({ from, to }: RangeQuery): Promise<ProfitLossDto> {
    const [orders, purchases, expenses, payouts] = await Promise.all([
      this.delivered(from, to),
      this.prisma.db.purchase.groupBy({
        by: ['category'],
        where: { date: columnRange(from, to) },
        _sum: { total: true },
      }),
      this.prisma.db.expense.findMany({
        where: { date: columnRange(from, to) },
        select: { amount: true, category: { select: { code: true } } },
      }),
      this.prisma.db.riderPayout.aggregate({
        where: { date: columnRange(from, to) },
        _sum: { amount: true },
      }),
    ]);
    const food = sum(orders.map((order) => order.subtotal.minus(order.discount)));
    const charges = sum(orders.map((order) => order.deliveryCharge ?? ZERO));
    const purchaseBy = zeroRecord(PURCHASE_CATEGORIES);
    for (const group of purchases) purchaseBy[group.category] = group._sum.total ?? ZERO;
    const expenseBy = zeroRecord(EXPENSE_CODES);
    for (const expense of expenses)
      expenseBy[expense.category.code] = expenseBy[expense.category.code].plus(expense.amount);
    const purchaseTotal = sum(Object.values<Decimal>(purchaseBy));
    const expenseTotal = sum(Object.values<Decimal>(expenseBy));
    const sales = food.plus(charges);
    return {
      from,
      to,
      orders: orders.length,
      persons: orders.reduce(
        (total, order) => total + order.items.reduce((count, item) => count + linePersons(item), 0),
        0,
      ),
      foodSales: fixed(food),
      deliveryCharges: fixed(charges),
      sales: fixed(sales),
      purchases: fixedRecord(purchaseBy),
      purchaseTotal: fixed(purchaseTotal),
      expenses: fixedRecord(expenseBy),
      expenseTotal: fixed(expenseTotal),
      riderPayouts: fixed(payouts._sum.amount ?? ZERO),
      grossProfit: fixed(sales.minus(purchaseTotal)),
      netProfit: fixed(sales.minus(purchaseTotal).minus(expenseTotal)),
    };
  }

  /** Sales by item and by category (line totals, before order discounts), best sellers first. */
  async sales({ from, to }: RangeQuery): Promise<SalesReportDto> {
    const items = await this.prisma.orderItem.findMany({
      where: { order: { status: OrderStatus.DELIVERED, deliveredAt: instantRange(from, to) } },
      include: { product: { select: { category: { select: { nameBn: true } } } } },
    });
    const byItem = new Map<
      string,
      { quantity: number; persons: number; revenue: Decimal; orders: Set<string> }
    >();
    const byCategory = new Map<string, { quantity: number; revenue: Decimal }>();
    for (const item of items) {
      const entry = byItem.get(item.nameBn) ?? {
        quantity: 0,
        persons: 0,
        revenue: ZERO,
        orders: new Set<string>(),
      };
      entry.quantity += item.quantity;
      entry.persons += linePersons(item);
      entry.revenue = entry.revenue.plus(item.lineTotal);
      entry.orders.add(item.orderId);
      byItem.set(item.nameBn, entry);
      const category =
        item.product?.category.nameBn ?? (item.setMenuId ? 'সেট ম্যানু' : 'অনুষ্ঠান');
      const group = byCategory.get(category) ?? { quantity: 0, revenue: ZERO };
      group.quantity += item.quantity;
      group.revenue = group.revenue.plus(item.lineTotal);
      byCategory.set(category, group);
    }
    return {
      from,
      to,
      byItem: [...byItem.entries()]
        .map(([nameBn, entry]) => ({
          nameBn,
          quantity: entry.quantity,
          persons: entry.persons,
          revenue: fixed(entry.revenue),
          orders: entry.orders.size,
        }))
        .sort((a, b) => new Prisma.Decimal(b.revenue).comparedTo(a.revenue)),
      byCategory: [...byCategory.entries()]
        .map(([categoryBn, entry]) => ({
          categoryBn,
          quantity: entry.quantity,
          revenue: fixed(entry.revenue),
        }))
        .sort((a, b) => new Prisma.Decimal(b.revenue).comparedTo(a.revenue)),
    };
  }

  async riders({ from, to }: RangeQuery): Promise<RiderReportDto> {
    const [riders, orders, cash, payouts] = await Promise.all([
      this.prisma.rider.findMany({ select: { id: true, name: true } }),
      this.prisma.order.groupBy({
        by: ['riderId'],
        where: {
          status: OrderStatus.DELIVERED,
          deliveredAt: instantRange(from, to),
          riderId: { not: null },
        },
        _count: { _all: true },
        _sum: { deliveryCharge: true },
      }),
      this.prisma.payment.findMany({
        where: {
          deletedAt: null,
          method: PaymentMethod.CASH,
          receivedAt: instantRange(from, to),
          receivedBy: { riderId: { not: null } },
        },
        select: { amount: true, receivedBy: { select: { riderId: true } } },
      }),
      this.prisma.db.riderPayout.groupBy({
        by: ['riderId'],
        where: { date: columnRange(from, to) },
        _sum: { amount: true },
      }),
    ]);
    const cashBy = new Map<string, Decimal>();
    for (const payment of cash) {
      const riderId = payment.receivedBy?.riderId;
      if (riderId) cashBy.set(riderId, (cashBy.get(riderId) ?? ZERO).plus(payment.amount));
    }
    const rows = riders
      .map((rider) => {
        const delivered = orders.find((group) => group.riderId === rider.id);
        return {
          riderId: rider.id,
          name: rider.name,
          delivered: delivered?._count._all ?? 0,
          deliveryCharges: fixed(delivered?._sum.deliveryCharge ?? ZERO),
          cashCollected: fixed(cashBy.get(rider.id) ?? ZERO),
          payouts: fixed(payouts.find((group) => group.riderId === rider.id)?._sum.amount ?? ZERO),
        };
      })
      .filter((row) => row.delivered > 0 || row.payouts !== '0.00' || row.cashCollected !== '0.00')
      .sort((a, b) => b.delivered - a.delivered);
    return { from, to, riders: rows };
  }

  async zones({ from, to }: RangeQuery): Promise<ZoneReportDto> {
    const orders = await this.prisma.order.findMany({
      where: { status: OrderStatus.DELIVERED, deliveredAt: instantRange(from, to) },
      select: { addressSnapshot: true, subtotal: true, discount: true, deliveryCharge: true },
    });
    const byZone = new Map<string, { orders: number; sales: Decimal; deliveryCharges: Decimal }>();
    for (const order of orders) {
      const zone = readAddress(order.addressSnapshot).zoneNameBn ?? '—';
      const entry = byZone.get(zone) ?? { orders: 0, sales: ZERO, deliveryCharges: ZERO };
      entry.orders += 1;
      entry.sales = entry.sales.plus(
        orderTotal(order.subtotal, order.discount, order.deliveryCharge),
      );
      entry.deliveryCharges = entry.deliveryCharges.plus(order.deliveryCharge ?? ZERO);
      byZone.set(zone, entry);
    }
    return {
      from,
      to,
      zones: [...byZone.entries()]
        .map(([zoneBn, entry]) => ({
          zoneBn,
          orders: entry.orders,
          sales: fixed(entry.sales),
          deliveryCharges: fixed(entry.deliveryCharges),
        }))
        .sort((a, b) => b.orders - a.orders),
    };
  }

  async dashboard(): Promise<DashboardDto> {
    const today = this.today();
    const back = (days: number) =>
      dhakaDate(new Date(dhakaDayRange(today).start.getTime() - days * DAY_MS + DAY_MS / 2));
    const window = async (from: string) => {
      const [placed, delivered] = await Promise.all([
        this.prisma.order.count({ where: { createdAt: instantRange(from, today) } }),
        this.delivered(from, today),
      ]);
      const sales = sum(
        delivered.map((order) => orderTotal(order.subtotal, order.discount, order.deliveryCharge)),
      );
      return {
        orders: placed,
        delivered: delivered.length,
        sales: fixed(sales),
        persons: delivered.reduce(
          (total, order) =>
            total + order.items.reduce((count, item) => count + linePersons(item), 0),
          0,
        ),
        averageOrderValue: fixed(
          delivered.length
            ? sales.dividedBy(delivered.length).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
            : ZERO,
        ),
      };
    };
    const seriesFrom = back(29);
    const [todayWindow, week, month, due, awaiting, low, recent] = await Promise.all([
      window(today),
      window(back(6)),
      window(seriesFrom),
      this.prisma.$queryRaw<{ due: Decimal | null }[]>`
        SELECT SUM(o."total" - COALESCE(p."paid", 0)) AS "due"
        FROM "Order" o
        LEFT JOIN (SELECT "orderId", SUM("amount") AS "paid" FROM "Payment" WHERE "deletedAt" IS NULL GROUP BY "orderId") p
          ON p."orderId" = o."id"
        WHERE o."status" = 'DELIVERED' AND o."paymentStatus" IN (${PaymentStatus.UNPAID}::"PaymentStatus", ${PaymentStatus.PARTIAL}::"PaymentStatus")`,
      this.prisma.order.count({
        where: { status: OrderStatus.PENDING_CONFIRMATION, deliveryCharge: null },
      }),
      this.inventory.lowStock(),
      this.prisma.order.findMany({
        where: { status: OrderStatus.DELIVERED, deliveredAt: instantRange(seriesFrom, today) },
        select: { deliveredAt: true, subtotal: true, discount: true, deliveryCharge: true },
      }),
    ]);
    const series = new Map<string, { sales: Decimal; orders: number }>();
    for (let day = seriesFrom; day <= today; day = nextDay(day))
      series.set(day, { sales: ZERO, orders: 0 });
    for (const order of recent) {
      const entry = order.deliveredAt ? series.get(dhakaDate(order.deliveredAt)) : undefined;
      if (!entry) continue;
      entry.sales = entry.sales.plus(
        orderTotal(order.subtotal, order.discount, order.deliveryCharge),
      );
      entry.orders += 1;
    }
    return {
      today: todayWindow,
      last7Days: week,
      last30Days: month,
      dueOutstanding: fixed(new Prisma.Decimal(due[0]?.due ?? 0)),
      awaitingDeliveryCharge: awaiting,
      lowStock: low.length,
      series: [...series.entries()].map(([date, entry]) => ({
        date,
        sales: fixed(entry.sales),
        orders: entry.orders,
      })),
    };
  }
}
