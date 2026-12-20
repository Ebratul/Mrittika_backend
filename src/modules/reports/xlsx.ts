import ExcelJS from 'exceljs';

import type { StatementDto } from '../inventory/inventory.interface.js';
import type { CashBookDto, DailyAccountsDto } from './report.interface.js';
import { ACCOUNT_EXPENSE_CODES } from './report.schemas.js';

const TAKA = '"৳"#,##0.00';
const QUANTITY = '#,##0.000';
// Neutral until the owner's sample workbook gives the real colours (business-rules §4.1 OPEN).
const HEADER_FILL = 'FFE9DFCF';
const TOTAL_FILL = 'FFF6F1E8';

/**
 * Excel stores numbers as doubles. Amounts arrive as two-decimal strings and stay exact to the paisa in a
 * double, so this conversion is for display only; no arithmetic happens on the result.
 */
function amount(value: string): number {
  return Number(value);
}

function sheet(
  workbook: ExcelJS.Workbook,
  name: string,
  headers: readonly string[],
  widths: readonly number[],
) {
  const worksheet = workbook.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] });
  worksheet.columns = headers.map((header, index) => ({ header, width: widths[index] ?? 14 }));
  const row = worksheet.getRow(1);
  row.font = { bold: true };
  row.alignment = { vertical: 'middle', wrapText: true };
  row.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_FILL } };
  });
  return worksheet;
}

function totalRow(worksheet: ExcelJS.Worksheet, values: (string | number | null)[]): void {
  const row = worksheet.addRow(values);
  row.font = { bold: true };
  row.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: TOTAL_FILL } };
  });
}

function formatColumns(
  worksheet: ExcelJS.Worksheet,
  columns: readonly number[],
  numFmt: string,
): void {
  for (const column of columns) worksheet.getColumn(column).numFmt = numFmt;
}

async function toBuffer(workbook: ExcelJS.Workbook): Promise<Buffer> {
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

export const CASH_BOOK_HEADERS = [
  'Raider Name',
  'Status',
  'Location / Area',
  'Phone No',
  'Cm No',
  'Food Details',
  'Person',
  'Cash',
  'bKash',
  'bank',
  'Nogod',
  'Advance',
  'DC',
] as const;

/** One tab named like the owner's (25.10.26): orders left, money out right, totals row (business-rules §4.1). */
export function cashBookXlsx(report: CashBookDto): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const [year, month, day] = report.date.split('-');
  const worksheet = sheet(
    workbook,
    `${day ?? ''}.${month ?? ''}.${(year ?? '').slice(2)}`,
    CASH_BOOK_HEADERS,
    [14, 18, 18, 14, 13, 44, 8, 12, 12, 12, 12, 12, 10],
  );
  for (const row of report.rows) {
    worksheet.addRow([
      row.riderName,
      `${row.status} / ${row.paymentStatus}`,
      row.area,
      row.phone,
      row.orderNo,
      row.foodDetails,
      row.persons,
      amount(row.cash),
      amount(row.bkash),
      amount(row.bank),
      amount(row.nagad),
      amount(row.advance),
      amount(row.deliveryCharge),
    ]);
  }
  const t = report.totals;
  totalRow(worksheet, [
    'Total',
    null,
    null,
    null,
    null,
    null,
    t.persons,
    amount(t.cash),
    amount(t.bkash),
    amount(t.bank),
    amount(t.nagad),
    amount(t.advance),
    amount(t.deliveryCharge),
  ]);
  formatColumns(worksheet, [8, 9, 10, 11, 12, 13], TAKA);

  // The right-hand block: cost details / payments out.
  const out = workbook.addWorksheet('Cost details', { views: [{ state: 'frozen', ySplit: 1 }] });
  out.columns = [
    { header: 'Block', width: 12 },
    { header: 'Details', width: 28 },
    { header: 'Amount', width: 14 },
  ];
  out.getRow(1).font = { bold: true };
  out.getRow(1).eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_FILL } };
  });
  const blocks = [
    ['Raidar', report.out.rider],
    ['Bazar', report.out.bazar],
    ['Creditor', report.out.creditor],
    ['Bkash', report.out.bkash],
  ] as const;
  for (const [name, block] of blocks) {
    for (const line of block.lines) out.addRow([name, line.label, amount(line.amount)]);
    totalRow(out, [`${name} total`, null, amount(block.total)]);
  }
  formatColumns(out, [3], TAKA);
  return toBuffer(workbook);
}

export const PURCHASE_HEADERS = [
  'Grocery',
  'Chicken',
  'Beef',
  'Vuri',
  'Kolija',
  'Kachchi',
  'Leg Roast',
  'Mutton',
  'Fish',
  'Shutki',
  'Vegetable',
  'Egg',
  'Doi',
  'Dala',
  'Packaging',
] as const;
export const PURCHASE_KEYS = [
  'GROCERY',
  'CHICKEN',
  'BEEF',
  'VURI',
  'KOLIJA',
  'KACHCHI',
  'LEG_ROAST',
  'MUTTON',
  'FISH',
  'SHUTKI',
  'VEGETABLE',
  'EGG',
  'DOI',
  'DALA',
  'PACKAGING',
] as const;
export const EXPENSE_HEADERS = [
  'Marketing',
  'Daily Cost',
  'Gas',
  'Transport',
  'Snacks',
  'Utilities',
  'Rider',
  'Other',
] as const;

/** One sheet for the month, one row per day (business-rules §4.2). */
export function dailyAccountsXlsx(report: DailyAccountsDto): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const headers = [
    'Date',
    'Sale',
    'DC',
    'Person',
    ...PURCHASE_HEADERS,
    'Purchase total',
    ...EXPENSE_HEADERS,
    'Expense total',
    'Rider payouts',
    'Net',
  ];
  const worksheet = sheet(workbook, report.month, headers, [12]);
  type Columns = Omit<DailyAccountsDto['totals'], never>;
  const values = (entry: Columns) => [
    amount(entry.sale),
    amount(entry.deliveryCharge),
    entry.persons,
    ...PURCHASE_KEYS.map((key) => amount(entry.purchases[key])),
    amount(entry.purchaseTotal),
    ...ACCOUNT_EXPENSE_CODES.map((code) => amount(entry.expenses[code])),
    amount(entry.expenseTotal),
    amount(entry.riderPayouts),
    amount(entry.net),
  ];
  for (const day of report.days) {
    const row = worksheet.addRow([day.date, ...values(day)]);
    // Good and bad days against the target, as the owner colours them (red / green).
    if (day.metTarget !== null) {
      row.getCell(2).fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: day.metTarget ? 'FFD7EBD0' : 'FFF3D3CF' },
      };
    }
  }
  totalRow(worksheet, ['Total', ...values(report.totals)]);
  formatColumns(
    worksheet,
    headers.map((_, index) => index + 1).filter((column) => column !== 1 && column !== 4),
    TAKA,
  );
  return toBuffer(workbook);
}

export const STOCK_HEADERS = [
  'Items Name',
  'MRP',
  'Opening',
  'Today Purchase',
  'Total',
  'Consumption',
  'Waste',
  'Adjustment',
  'Closing',
  'Closing value',
] as const;

/** The stock statement with the sheet's columns, plus the new waste and adjustment (business-rules §4.3). */
export function stockXlsx(report: StatementDto): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const worksheet = sheet(
    workbook,
    report.date,
    STOCK_HEADERS,
    [26, 10, 11, 14, 11, 13, 10, 12, 11, 14],
  );
  for (const row of report.rows) {
    worksheet.addRow([
      `${row.nameBn} (${row.nameEn})`,
      amount(row.unitCost),
      amount(row.opening),
      amount(row.purchase),
      amount(row.total),
      amount(row.consumption),
      amount(row.waste),
      amount(row.adjustment),
      amount(row.closing),
      amount(row.closingValue),
    ]);
  }
  totalRow(worksheet, [
    'Total',
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    amount(report.totals.closingValue),
  ]);
  formatColumns(worksheet, [2, 10], TAKA);
  formatColumns(worksheet, [3, 4, 5, 6, 7, 8, 9], QUANTITY);
  return toBuffer(workbook);
}
