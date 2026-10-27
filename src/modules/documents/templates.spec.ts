import { describe, expect, it } from 'vitest';

import { Prisma } from '../../generated/prisma/client.js';
import type { DetailRow } from '../orders/order.mappers.js';
import { escapeHtml } from './html.js';
import { invoiceHtml, kitchenTicketHtml } from './templates.js';

const d = (value: string) => new Prisma.Decimal(value);

const item = {
  id: 'i1',
  orderId: 'o1',
  productId: null,
  variantId: null,
  setMenuId: null,
  nameBn: 'খানদানি ডালা',
  nameEn: 'Khandani Dala',
  variantLabelBn: '৬ জনের',
  variantLabelEn: '6 persons',
  persons: 6,
  quantity: 1,
  unitPrice: d('4000'),
  lineTotal: d('4000'),
  createdAt: new Date(),
  updatedAt: new Date(),
};

function order(overrides: Partial<DetailRow> = {}): DetailRow {
  return {
    orderNo: 'MCS-000123',
    contactName: '<script>alert(1)</script>',
    contactPhone: '01712345678',
    addressSnapshot: {
      zoneNameBn: 'কোতোয়ালী',
      zoneNameEn: 'Kotowali',
      addressLine: 'বাড়ি ১২',
      landmark: null,
    },
    subtotal: d('4000'),
    discount: d('0'),
    deliveryCharge: null,
    createdAt: new Date('2026-10-27T06:00:00Z'),
    scheduledAt: new Date('2026-10-28T07:00:00Z'),
    notes: 'ঝাল কম',
    items: [item],
    payments: [],
    ...overrides,
  } as unknown as DetailRow;
}

describe('document templates', () => {
  it('escapes customer text', () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe(
      '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;',
    );
    const html = invoiceHtml(order(), null, 'staff');
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });

  it('shows a pending delivery charge and a provisional total', () => {
    const html = invoiceHtml(order(), null, 'staff');
    expect(html).toContain('পরে যোগ হবে');
    expect(html).toContain('সর্বমোট (সাময়িক)');
    expect(html).toContain('৳৪,০০০');
  });

  it('lists payments, advances and refunds once the charge is set', () => {
    const payments = [
      {
        method: 'BKASH',
        amount: d('500'),
        isAdvance: true,
        refundOfId: null,
        receivedAt: new Date(),
      },
      {
        method: 'CASH',
        amount: d('-100'),
        isAdvance: false,
        refundOfId: 'p1',
        receivedAt: new Date(),
      },
    ];
    const html = invoiceHtml(
      order({ deliveryCharge: d('150'), discount: d('50'), payments } as never),
      null,
      'staff',
    );
    expect(html).toContain('বিকাশ (অগ্রিম)');
    expect(html).toContain('ক্যাশ (ফেরত)');
    expect(html).toContain('ডিসকাউন্ট');
    expect(html).not.toContain('সাময়িক');
  });

  it('prints the kitchen ticket without prices', () => {
    const html = kitchenTicketHtml(order());
    expect(html).toContain('MCS-000123');
    expect(html).toContain('ঝাল কম');
    expect(html).not.toContain('৳');
  });

  it('leaves the street address and the full phone out of the customer copy', () => {
    const staffCopy = invoiceHtml(order(), null, 'staff');
    const customerCopy = invoiceHtml(order(), null, 'customer');
    expect(staffCopy).toContain('বাড়ি ১২');
    expect(customerCopy).not.toContain('বাড়ি ১২');
    expect(customerCopy).toContain('কোতোয়ালী');
    expect(customerCopy).not.toContain('০১৭১২৩৪৫৬৭৮');
    expect(customerCopy).toContain('০১৭****৫৬৭৮');
  });
});
