import { Controller, Get, Query, StreamableFile } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';

import { Permissions } from '../../common/auth/decorators.js';
import { Permission } from '../../common/auth/permissions.js';
import { ApiErrors } from '../auth/api-docs.js';
import { PdfRenderer } from '../documents/pdf.renderer.js';
import type { StatementDto } from '../inventory/inventory.schemas.js';
import { statementSchema } from '../inventory/inventory.schemas.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { cashBookHtml, dailyAccountsHtml, stockHtml } from './report-html.js';
import {
  type CashBookDto,
  cashBookSchema,
  type DailyAccountsDto,
  dailyAccountsSchema,
  type DashboardDto,
  dashboardSchema,
  type DayReportQuery,
  dayReportQuerySchema,
  type MonthReportQuery,
  monthReportQuerySchema,
  type ProfitLossDto,
  profitLossSchema,
  type RangeQuery,
  rangeQuerySchema,
  type ReportFormat,
  type RiderReportDto,
  riderReportSchema,
  type SalesReportDto,
  salesReportSchema,
  type ZoneReportDto,
  zoneReportSchema,
} from './reports.schemas.js';
import { ReportsService } from './reports.service.js';
import { cashBookXlsx, dailyAccountsXlsx, stockXlsx } from './xlsx.js';

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

function file(buffer: Buffer, name: string, type: string): StreamableFile {
  return new StreamableFile(buffer, {
    type,
    disposition: `attachment; filename="${name}"`,
    length: buffer.length,
  });
}

@ApiTags('admin: reports')
@ApiBearerAuth('staff')
@Permissions(Permission.ReportsRead)
@ApiErrors([401, 'UNAUTHORIZED'], [403, 'FORBIDDEN (needs reports:read)'])
@Controller('admin/reports')
export class ReportsController {
  constructor(
    private readonly reports: ReportsService,
    private readonly inventory: InventoryService,
    private readonly pdf: PdfRenderer,
  ) {}

  /** The three sheets come as JSON, an Excel workbook or a PDF of the same rows. */
  private async deliver<T>(
    format: ReportFormat,
    report: T,
    name: string,
    xlsx: (report: T) => Promise<Buffer>,
    html: (report: T) => string,
  ): Promise<T | StreamableFile> {
    if (format === 'xlsx') return file(await xlsx(report), `${name}.xlsx`, XLSX);
    if (format === 'pdf')
      return file(await this.pdf.render(html(report)), `${name}.pdf`, 'application/pdf');
    return report;
  }

  @Get('cash-book')
  @ApiProduces('application/json', XLSX, 'application/pdf')
  @ApiOperation({
    summary: 'Daily Cash Book',
    description:
      'Orders delivered on the Dhaka day with money in by method (advances included; Advance shows that part) and DC; money out: rider payouts, bazar (paid on the spot), creditor (supplier payments), bKash out (business-rules §4.1).',
  })
  @ApiOkResponse({ description: 'Cash book', standardSchema: cashBookSchema })
  @ApiErrors([503, 'PDF_UNAVAILABLE (format=pdf)'])
  async cashBook(
    @Query({ schema: dayReportQuerySchema }) query: DayReportQuery,
  ): Promise<CashBookDto | StreamableFile> {
    const date = query.date ?? this.reports.today();
    return this.deliver(
      query.format,
      await this.reports.cashBook(date),
      `cash-book-${date}`,
      cashBookXlsx,
      cashBookHtml,
    );
  }

  @Get('daily-accounts')
  @ApiProduces('application/json', XLSX, 'application/pdf')
  @ApiOperation({
    summary: 'Daily Accounts for a month',
    description:
      'Per day: sale (delivered totals, delivery charges included and shown apart), persons, purchases per category, expenses per category, rider payouts, net = sale − purchases − expenses (business-rules §4.2).',
  })
  @ApiOkResponse({ description: 'Daily accounts', standardSchema: dailyAccountsSchema })
  @ApiErrors([503, 'PDF_UNAVAILABLE (format=pdf)'])
  async dailyAccounts(
    @Query({ schema: monthReportQuerySchema }) query: MonthReportQuery,
  ): Promise<DailyAccountsDto | StreamableFile> {
    const month = query.month ?? this.reports.currentMonth();
    return this.deliver(
      query.format,
      await this.reports.dailyAccounts(month),
      `daily-accounts-${month}`,
      dailyAccountsXlsx,
      dailyAccountsHtml,
    );
  }

  @Get('stock')
  @ApiProduces('application/json', XLSX, 'application/pdf')
  @ApiOperation({
    summary: 'Daily Stock Statement',
    description: 'Columns as the stock sheet, plus waste and adjustment (business-rules §4.3).',
  })
  @ApiOkResponse({ description: 'Stock statement', standardSchema: statementSchema })
  @ApiErrors([503, 'PDF_UNAVAILABLE (format=pdf)'])
  async stock(
    @Query({ schema: dayReportQuerySchema }) query: DayReportQuery,
  ): Promise<StatementDto | StreamableFile> {
    const report = await this.inventory.statement(query.date);
    return this.deliver(query.format, report, `stock-${report.date}`, stockXlsx, stockHtml);
  }

  @Get('profit-loss')
  @ApiOperation({ summary: 'Profit and loss for a range of Dhaka days' })
  @ApiOkResponse({ description: 'P&L', standardSchema: profitLossSchema })
  profitLoss(@Query({ schema: rangeQuerySchema }) query: RangeQuery): Promise<ProfitLossDto> {
    return this.reports.profitLoss(query);
  }

  @Get('sales')
  @ApiOperation({ summary: 'Sales by item and category (best sellers first)' })
  @ApiOkResponse({ description: 'Sales', standardSchema: salesReportSchema })
  sales(@Query({ schema: rangeQuerySchema }) query: RangeQuery): Promise<SalesReportDto> {
    return this.reports.sales(query);
  }

  @Get('riders')
  @ApiOperation({ summary: 'Deliveries, delivery charges, cash collected and payouts per rider' })
  @ApiOkResponse({ description: 'Riders', standardSchema: riderReportSchema })
  riders(@Query({ schema: rangeQuerySchema }) query: RangeQuery): Promise<RiderReportDto> {
    return this.reports.riders(query);
  }

  @Get('zones')
  @ApiOperation({ summary: 'Orders, sales and delivery charges per zone' })
  @ApiOkResponse({ description: 'Zones', standardSchema: zoneReportSchema })
  zones(@Query({ schema: rangeQuerySchema }) query: RangeQuery): Promise<ZoneReportDto> {
    return this.reports.zones(query);
  }

  @Get('dashboard')
  @ApiOperation({
    summary:
      'Dashboard figures: today, 7 and 30 days, dues, orders awaiting a charge, low stock, 30-day series',
  })
  @ApiOkResponse({ description: 'Dashboard', standardSchema: dashboardSchema })
  dashboard(): Promise<DashboardDto> {
    return this.reports.dashboard();
  }
}
