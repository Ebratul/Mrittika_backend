import { toBanglaDigits } from '../../common/i18n/digits.js';
import { formatTaka } from '../../common/i18n/money.js';
import { maskPhone } from '../../common/phone/bd-phone.js';
import type { BusinessProfile } from '../../generated/prisma/client.js';
import type { DetailRow, KitchenRow } from '../orders/order.mappers.js';
import { moneyOf, readAddress } from '../orders/order.mappers.js';
import { DOCUMENT_FONT, fontFaces } from './fonts.js';
import { escapeHtml as e } from './html.js';

// "নগদ" is also the Nagad wallet, so cash is written ক্যাশ as on the shop's memos.
const METHOD_BN: Record<string, string> = {
  CASH: 'ক্যাশ',
  BKASH: 'বিকাশ',
  NAGAD: 'নগদ',
  BANK: 'ব্যাংক',
};

function when(date: Date | null): string {
  if (!date) return '—';
  return new Intl.DateTimeFormat('bn-BD', {
    timeZone: 'Asia/Dhaka',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

function page(title: string, body: string, extraCss = ''): string {
  return `<!doctype html><html lang="bn"><head><meta charset="utf-8"><title>${e(title)}</title><style>
${fontFaces()}
@page{size:A5;margin:12mm}
*{box-sizing:border-box}
body{font-family:'${DOCUMENT_FONT}',sans-serif;font-size:11pt;color:#1f1a14;margin:0}
h1{font-size:15pt;margin:0}
.muted{color:#6b6157}
table{width:100%;border-collapse:collapse;margin-top:8px}
th,td{padding:4px 6px;border-bottom:1px solid #e4dccf;text-align:left;vertical-align:top}
th{font-weight:700;background:#f6f1e8}
.num{text-align:right;white-space:nowrap}
${extraCss}
</style></head><body>${body}</body></html>`;
}

/**
 * Who the memo is for. The copy fetched through tracking (order number + phone) leaves out the street
 * address and masks the phone: those two values alone must not reveal where and when food arrives.
 */
export type InvoiceAudience = 'staff' | 'customer';

/** Cash memo for the customer and the cash book (Bangla, as the shop writes them by hand). */
export function invoiceHtml(
  order: DetailRow,
  profile: BusinessProfile | null,
  audience: InvoiceAudience,
): string {
  const staff = audience === 'staff';
  const money = moneyOf(order);
  const address = readAddress(order.addressSnapshot);
  const rows = order.items
    .map(
      (item, index) =>
        `<tr><td>${toBanglaDigits(index + 1)}</td><td>${e(item.nameBn)}${
          item.variantLabelBn ? ` <span class="muted">(${e(item.variantLabelBn)})</span>` : ''
        }</td><td class="num">${toBanglaDigits(item.quantity)}</td><td class="num">${formatTaka(item.unitPrice, 'bn')}</td><td class="num">${formatTaka(item.lineTotal, 'bn')}</td></tr>`,
    )
    .join('');
  const payments = order.payments
    .map(
      (payment) =>
        `<tr><td>${when(payment.receivedAt)}</td><td>${e(METHOD_BN[payment.method] ?? payment.method)}${
          payment.isAdvance ? ' (অগ্রিম)' : ''
        }${payment.refundOfId ? ' (ফেরত)' : ''}</td><td class="num">${formatTaka(payment.amount, 'bn')}</td></tr>`,
    )
    .join('');
  const total = (label: string, value: string, strong = false) =>
    `<tr${strong ? ' style="font-weight:700"' : ''}><td colspan="4" class="num">${label}</td><td class="num">${value}</td></tr>`;
  return page(
    `${order.orderNo} ক্যাশ মেমো`,
    `<header style="display:flex;justify-content:space-between;gap:12px;border-bottom:2px solid #8a4b2a;padding-bottom:6px">
<div><h1>${e(profile?.nameBn ?? 'মৃত্তিকা ক্যাটারিং সার্ভিস')}</h1><div class="muted">${e(profile?.addressBn)}</div><div class="muted">${e(profile?.phones.join(', '))}</div></div>
<div style="text-align:right"><div style="font-weight:700">ক্যাশ মেমো</div><div>${e(order.orderNo)}</div><div class="muted">${when(order.createdAt)}</div></div>
</header>
<section style="margin-top:8px">
<div><b>গ্রাহক:</b> ${e(order.contactName)} · ${toBanglaDigits(e(staff ? order.contactPhone : maskPhone(order.contactPhone)))}</div>
<div><b>ঠিকানা:</b> ${staff ? `${e(address.addressLine)}${address.landmark ? `, ${e(address.landmark)}` : ''}` : ''}${address.zoneNameBn ? ` (${e(address.zoneNameBn)})` : ''}</div>
<div><b>ডেলিভারি:</b> ${when(order.scheduledAt)}</div>
</section>
<table><thead><tr><th>#</th><th>আইটেম</th><th class="num">পরিমাণ</th><th class="num">দর</th><th class="num">মোট</th></tr></thead><tbody>${rows}
${total('সাবটোটাল', formatTaka(money.subtotal, 'bn'))}
${money.discount !== '0.00' ? total('ডিসকাউন্ট', `− ${formatTaka(money.discount, 'bn')}`) : ''}
${total('ডেলিভারি চার্জ', money.deliveryCharge === null ? 'পরে যোগ হবে' : formatTaka(money.deliveryCharge, 'bn'))}
${total(money.deliveryChargePending ? 'সর্বমোট (সাময়িক)' : 'সর্বমোট', formatTaka(money.total, 'bn'), true)}
${total('পরিশোধিত', formatTaka(money.paid, 'bn'))}
${total('বাকি', formatTaka(money.due, 'bn'), true)}
</tbody></table>
${payments ? `<table><thead><tr><th>তারিখ</th><th>মাধ্যম</th><th class="num">টাকা</th></tr></thead><tbody>${payments}</tbody></table>` : ''}
<p class="muted" style="margin-top:14px;text-align:center">মৃত্তিকার সাথে থাকার জন্য ধন্যবাদ।</p>`,
  );
}

/** What the kitchen cooks: big order number, time, lines with persons, notes. No prices. */
export function kitchenTicketHtml(order: KitchenRow): string {
  const address = readAddress(order.addressSnapshot);
  const rows = order.items
    .map(
      (item) =>
        `<tr><td style="font-size:14pt">${e(item.nameBn)}${item.variantLabelBn ? ` <b>(${e(item.variantLabelBn)})</b>` : ''}</td><td class="num" style="font-size:14pt">× ${toBanglaDigits(item.quantity)}</td></tr>`,
    )
    .join('');
  return page(
    `${order.orderNo} কিচেন টিকেট`,
    `<h1 style="font-size:22pt">${e(order.orderNo)}</h1>
<div style="font-size:13pt"><b>সময়:</b> ${when(order.scheduledAt)}${address.zoneNameBn ? ` · ${e(address.zoneNameBn)}` : ''}</div>
<table><tbody>${rows}</tbody></table>
${order.notes ? `<p style="font-size:13pt;border:2px dashed #8a4b2a;padding:6px"><b>নোট:</b> ${e(order.notes)}</p>` : ''}`,
    '@page{size:80mm 200mm;margin:5mm}',
  );
}
