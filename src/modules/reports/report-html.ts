import { formatTaka } from '../../common/i18n/money.js';
import { DOCUMENT_FONT, fontFaces } from '../documents/fonts.js';
import { escapeHtml as e } from '../documents/html.js';
import type { StatementDto } from '../inventory/inventory.interface.js';
import type { CashBookDto, DailyAccountsDto } from './report.interface.js';
import { ACCOUNT_EXPENSE_CODES } from './report.schemas.js';
import {
  CASH_BOOK_HEADERS,
  EXPENSE_HEADERS,
  PURCHASE_HEADERS,
  PURCHASE_KEYS,
  STOCK_HEADERS,
} from './xlsx.js';

const taka = (value: string) => formatTaka(value, 'en');

function page(title: string, body: string): string {
  return `<!doctype html><html lang="bn"><head><meta charset="utf-8"><title>${e(title)}</title><style>
${fontFaces()}
@page{size:A4 landscape;margin:8mm}
body{font-family:'${DOCUMENT_FONT}',sans-serif;font-size:8pt;color:#1f1a14;margin:0}
h1{font-size:12pt;margin:0 0 6px}
table{width:100%;border-collapse:collapse;margin-bottom:8px}
th,td{border:1px solid #d8cfbf;padding:2px 4px;vertical-align:top}
th{background:#e9dfcf;font-weight:700}
.num{text-align:right;white-space:nowrap}
tr.total td{font-weight:700;background:#f6f1e8}
</style></head><body><h1>${e(title)}</h1>${body}</body></html>`;
}

function table(
  headers: readonly string[],
  rows: readonly (readonly string[])[],
  numeric: (index: number) => boolean,
  total?: readonly string[],
): string {
  const cells = (values: readonly string[], tag: 'td' | 'th') =>
    values
      .map(
        (value, index) =>
          `<${tag}${tag === 'td' && numeric(index) ? ' class="num"' : ''}>${e(value)}</${tag}>`,
      )
      .join('');
  return `<table><thead><tr>${cells(headers, 'th')}</tr></thead><tbody>${rows
    .map((row) => `<tr>${cells(row, 'td')}</tr>`)
    .join('')}${total ? `<tr class="total">${cells(total, 'td')}</tr>` : ''}</tbody></table>`;
}

export function cashBookHtml(report: CashBookDto): string {
  const t = report.totals;
  const orders = table(
    CASH_BOOK_HEADERS,
    report.rows.map((row) => [
      row.riderName ?? '',
      `${row.status} / ${row.paymentStatus}`,
      row.area ?? '',
      row.phone,
      row.orderNo,
      row.foodDetails,
      String(row.persons),
      taka(row.cash),
      taka(row.bkash),
      taka(row.bank),
      taka(row.nagad),
      taka(row.advance),
      taka(row.deliveryCharge),
    ]),
    (index) => index >= 6,
    [
      'Total',
      '',
      '',
      '',
      '',
      '',
      String(t.persons),
      taka(t.cash),
      taka(t.bkash),
      taka(t.bank),
      taka(t.nagad),
      taka(t.advance),
      taka(t.deliveryCharge),
    ],
  );
  const blocks = (
    [
      ['Raidar', report.out.rider],
      ['Bazar', report.out.bazar],
      ['Creditor', report.out.creditor],
      ['Bkash', report.out.bkash],
    ] as const
  ).flatMap(([name, block]) => [
    ...block.lines.map((line) => [name, line.label, taka(line.amount)]),
    [`${name} total`, '', taka(block.total)],
  ]);
  return page(
    `Daily Cash Book ${report.date}`,
    `${orders}${table(['Block', 'Details', 'Amount'], blocks, (index) => index === 2)}`,
  );
}

export function dailyAccountsHtml(report: DailyAccountsDto): string {
  const headers = [
    'Date',
    'Sale',
    'DC',
    'Person',
    ...PURCHASE_HEADERS,
    'Purchase',
    ...EXPENSE_HEADERS,
    'Expense',
    'Rider',
    'Net',
  ];
  const values = (entry: DailyAccountsDto['totals']) => [
    taka(entry.sale),
    taka(entry.deliveryCharge),
    String(entry.persons),
    ...PURCHASE_KEYS.map((key) => taka(entry.purchases[key])),
    taka(entry.purchaseTotal),
    ...ACCOUNT_EXPENSE_CODES.map((code) => taka(entry.expenses[code])),
    taka(entry.expenseTotal),
    taka(entry.riderPayouts),
    taka(entry.net),
  ];
  return page(
    `Daily Accounts ${report.month}`,
    table(
      headers,
      report.days.map((day) => [day.date.slice(8), ...values(day)]),
      (index) => index > 0,
      ['Total', ...values(report.totals)],
    ),
  );
}

export function stockHtml(report: StatementDto): string {
  return page(
    `Daily Stock Statement ${report.date}`,
    table(
      STOCK_HEADERS,
      report.rows.map((row) => [
        row.nameBn,
        taka(row.unitCost),
        row.opening,
        row.purchase,
        row.total,
        row.consumption,
        row.waste,
        row.adjustment,
        row.closing,
        taka(row.closingValue),
      ]),
      (index) => index > 0,
      ['Total', '', '', '', '', '', '', '', '', taka(report.totals.closingValue)],
    ),
  );
}
