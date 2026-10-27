import { z } from 'zod';

import { daysBetween } from '../../common/time/dhaka.js';
import {
  ExpenseCategoryCode,
  OrderStatus,
  PaymentStatus,
  PurchaseCategory,
} from '../../generated/prisma/client.js';
import { daySchema } from '../inventory/inventory.schemas.js';

const money = z.string().meta({ example: '4150.00' });
const monthSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'a month such as 2026-10')
  .meta({ example: '2026-10' });

export const FORMATS = ['json', 'xlsx', 'pdf'] as const;
export type ReportFormat = (typeof FORMATS)[number];
const format = z
  .enum(FORMATS)
  .default('json')
  .meta({ description: 'json, an Excel workbook or a PDF' });

export const dayReportQuerySchema = z.object({
  date: daySchema.optional().meta({ description: 'Dhaka business day; today when left out' }),
  format,
});
export type DayReportQuery = z.infer<typeof dayReportQuerySchema>;

export const monthReportQuerySchema = z.object({
  month: monthSchema.optional().meta({ description: 'Dhaka month; the current one when left out' }),
  format,
});
export type MonthReportQuery = z.infer<typeof monthReportQuerySchema>;

// A year at most: each report reads the range's rows into memory.
export const MAX_RANGE_DAYS = 366;

export const rangeQuerySchema = z
  .object({ from: daySchema, to: daySchema })
  .refine((query) => query.from <= query.to, { message: 'from is not after to', path: ['to'] })
  .refine((query) => daysBetween(query.from, query.to) < MAX_RANGE_DAYS, {
    message: `at most ${String(MAX_RANGE_DAYS)} days`,
    path: ['to'],
  });
export type RangeQuery = z.infer<typeof rangeQuerySchema>;

// ─── Cash book (business-rules §4.1) ─────────────────────────────────────────────────────────────

const cashColumns = {
  cash: money,
  bkash: money,
  bank: money,
  nagad: money,
  advance: money.meta({ description: 'The isAdvance part of the four method columns' }),
  deliveryCharge: money,
};

export const cashBookRowSchema = z.object({
  riderName: z.string().nullable(),
  status: z.enum(OrderStatus),
  paymentStatus: z.enum(PaymentStatus),
  area: z.string().nullable(),
  phone: z.string(),
  orderNo: z.string(),
  foodDetails: z.string().meta({ example: 'খানদানি ডালা (৬ জনের) × ১' }),
  persons: z.int(),
  ...cashColumns,
});
export type CashBookRow = z.infer<typeof cashBookRowSchema>;

const outLine = z.object({ label: z.string(), amount: money });

export const cashBookSchema = z.object({
  date: z.iso.date(),
  rows: z.array(cashBookRowSchema),
  totals: z.object({
    persons: z.int(),
    ...cashColumns,
    received: money.meta({ description: 'cash + bKash + bank + Nagad' }),
  }),
  out: z.object({
    rider: z.object({ lines: z.array(outLine), total: money }),
    bazar: z.object({ lines: z.array(outLine), total: money }),
    creditor: z.object({ lines: z.array(outLine), total: money }),
    bkash: z.object({ lines: z.array(outLine), total: money }),
  }),
});
export type CashBookDto = z.infer<typeof cashBookSchema>;

// ─── Daily accounts (business-rules §4.2) ────────────────────────────────────────────────────────

export const ACCOUNT_EXPENSE_CODES = [
  ExpenseCategoryCode.MARKETING,
  ExpenseCategoryCode.DAILY_COST,
  ExpenseCategoryCode.GAS,
  ExpenseCategoryCode.TRANSPORT,
  ExpenseCategoryCode.SNACKS,
  ExpenseCategoryCode.UTILITIES,
  ExpenseCategoryCode.RIDER,
  ExpenseCategoryCode.OTHER,
] as const;

const accountsColumns = {
  sale: money.meta({
    description: 'Σ totals of orders delivered that day, delivery charges included',
  }),
  deliveryCharge: money.meta({
    description: 'The delivery-charge part of sale (business-rules §4.2 OPEN)',
  }),
  persons: z.int(),
  purchases: z.record(z.enum(PurchaseCategory), money),
  purchaseTotal: money,
  expenses: z.record(z.enum(ExpenseCategoryCode), money),
  expenseTotal: money,
  riderPayouts: money.meta({
    description: 'Shown, not subtracted in net (business-rules §4.2 OPEN)',
  }),
  net: money.meta({ description: 'sale − purchaseTotal − expenseTotal' }),
};

export const dailyAccountsSchema = z.object({
  month: z.string(),
  target: money.nullable().meta({ description: 'accounts.dailySalesTarget, when set' }),
  days: z.array(
    z.object({ date: z.iso.date(), ...accountsColumns, metTarget: z.boolean().nullable() }),
  ),
  totals: z.object(accountsColumns),
});
export type DailyAccountsDto = z.infer<typeof dailyAccountsSchema>;

// ─── Analytics ───────────────────────────────────────────────────────────────────────────────────

export const profitLossSchema = z.object({
  from: z.iso.date(),
  to: z.iso.date(),
  orders: z.int(),
  persons: z.int(),
  foodSales: money.meta({ description: 'Σ (subtotal − discount) of delivered orders' }),
  deliveryCharges: money,
  sales: money,
  purchases: z.record(z.enum(PurchaseCategory), money),
  purchaseTotal: money,
  expenses: z.record(z.enum(ExpenseCategoryCode), money),
  expenseTotal: money,
  riderPayouts: money,
  grossProfit: money.meta({ description: 'sales − purchases' }),
  netProfit: money.meta({
    description: 'grossProfit − expenses (rider payouts shown, not subtracted)',
  }),
});
export type ProfitLossDto = z.infer<typeof profitLossSchema>;

export const salesReportSchema = z.object({
  from: z.iso.date(),
  to: z.iso.date(),
  byItem: z.array(
    z.object({
      nameBn: z.string(),
      quantity: z.int(),
      persons: z.int(),
      revenue: money,
      orders: z.int(),
    }),
  ),
  byCategory: z.array(z.object({ categoryBn: z.string(), quantity: z.int(), revenue: money })),
});
export type SalesReportDto = z.infer<typeof salesReportSchema>;

export const riderReportSchema = z.object({
  from: z.iso.date(),
  to: z.iso.date(),
  riders: z.array(
    z.object({
      riderId: z.uuid(),
      name: z.string(),
      delivered: z.int(),
      deliveryCharges: money,
      cashCollected: money.meta({ description: 'Cash payments the rider recorded at the door' }),
      payouts: money,
    }),
  ),
});
export type RiderReportDto = z.infer<typeof riderReportSchema>;

export const zoneReportSchema = z.object({
  from: z.iso.date(),
  to: z.iso.date(),
  zones: z.array(
    z.object({ zoneBn: z.string(), orders: z.int(), sales: money, deliveryCharges: money }),
  ),
});
export type ZoneReportDto = z.infer<typeof zoneReportSchema>;

const windowSchema = z.object({
  orders: z.int().meta({ description: 'Orders placed' }),
  delivered: z.int(),
  sales: money.meta({ description: 'Totals of orders delivered' }),
  persons: z.int(),
  averageOrderValue: money,
});

export const dashboardSchema = z.object({
  today: windowSchema,
  last7Days: windowSchema,
  last30Days: windowSchema,
  dueOutstanding: money.meta({ description: 'Still owed on delivered orders' }),
  awaitingDeliveryCharge: z.int(),
  lowStock: z.int(),
  series: z.array(z.object({ date: z.iso.date(), sales: money, orders: z.int() })).meta({
    description: 'Delivered sales per day for the last 30 days',
  }),
});
export type DashboardDto = z.infer<typeof dashboardSchema>;
