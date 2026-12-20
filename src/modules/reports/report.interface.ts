import type { z } from 'zod';

import type {
  cashBookRowSchema,
  cashBookSchema,
  dailyAccountsSchema,
  dashboardSchema,
  dayReportQuerySchema,
  monthReportQuerySchema,
  profitLossSchema,
  rangeQuerySchema,
  riderReportSchema,
  salesReportSchema,
  zoneReportSchema,
} from './report.schemas.js';

export type DayReportQuery = z.infer<typeof dayReportQuerySchema>;

export type MonthReportQuery = z.infer<typeof monthReportQuerySchema>;

export type RangeQuery = z.infer<typeof rangeQuerySchema>;

export type CashBookRow = z.infer<typeof cashBookRowSchema>;

export type CashBookDto = z.infer<typeof cashBookSchema>;

export type DailyAccountsDto = z.infer<typeof dailyAccountsSchema>;

export type ProfitLossDto = z.infer<typeof profitLossSchema>;

export type SalesReportDto = z.infer<typeof salesReportSchema>;

export type RiderReportDto = z.infer<typeof riderReportSchema>;

export type ZoneReportDto = z.infer<typeof zoneReportSchema>;

export type DashboardDto = z.infer<typeof dashboardSchema>;
