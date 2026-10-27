import { PaymentMethod } from '../../src/generated/prisma/client.js';

// Demo data for report testing. Never seeded in production. Rows follow the shape of the owner's
// 25.10.26 cash book tab (zones, party sizes, dala names, split and advance payments, riders); customer
// phone numbers are fake (01700000001 …) and prices are the catalog placeholders.

export const DEMO_DAY = '2026-10-25';

export interface DemoOrderSeed {
  zoneSlug: string;
  dalaSlug: string;
  persons: number;
  deliveryCharge: string;
  rider: string;
  /** Taken before delivery; the rest is collected on delivery with `restMethod`. */
  advance?: { method: PaymentMethod; amount: string };
  restMethod: PaymentMethod;
}

export const DEMO_ORDERS: readonly DemoOrderSeed[] = [
  {
    zoneSlug: 'kotowali',
    dalaSlug: 'beef-shahi-dala',
    persons: 4,
    deliveryCharge: '150.00',
    rider: 'Rocky',
    restMethod: PaymentMethod.CASH,
  },
  {
    zoneSlug: 'pahartoli',
    dalaSlug: 'mutton-shahi-dala',
    persons: 6,
    deliveryCharge: '200.00',
    rider: 'Rifat',
    advance: { method: PaymentMethod.BKASH, amount: '500.00' },
    restMethod: PaymentMethod.CASH,
  },
  {
    zoneSlug: 'akhtaruzzaman',
    dalaSlug: 'khandani-dala',
    persons: 3,
    deliveryCharge: '120.00',
    rider: 'Ariyan',
    restMethod: PaymentMethod.BKASH,
  },
  {
    zoneSlug: 'evercare-area',
    dalaSlug: 'double-khandani-dala',
    persons: 8,
    deliveryCharge: '250.00',
    rider: 'Irfan',
    advance: { method: PaymentMethod.NAGAD, amount: '1000.00' },
    restMethod: PaymentMethod.CASH,
  },
  {
    zoneSlug: 'baizid',
    dalaSlug: 'majbani-polaw-dala',
    persons: 2,
    deliveryCharge: '100.00',
    rider: 'Rocky',
    restMethod: PaymentMethod.CASH,
  },
  {
    zoneSlug: 'rawzan',
    dalaSlug: 'othity-appayan-dala',
    persons: 10,
    deliveryCharge: '350.00',
    rider: 'Rifat',
    advance: { method: PaymentMethod.BANK, amount: '2000.00' },
    restMethod: PaymentMethod.CASH,
  },
  {
    zoneSlug: 'dc-road',
    dalaSlug: 'beef-shahi-dala',
    persons: 6,
    deliveryCharge: '150.00',
    rider: 'Ariyan',
    restMethod: PaymentMethod.BKASH,
  },
  {
    zoneSlug: 'halishahar',
    dalaSlug: 'khandani-dala',
    persons: 4,
    deliveryCharge: '200.00',
    rider: 'Irfan',
    restMethod: PaymentMethod.CASH,
  },
  {
    zoneSlug: 'chowkbazar',
    dalaSlug: 'mutton-shahi-dala',
    persons: 3,
    deliveryCharge: '120.00',
    rider: 'Rocky',
    advance: { method: PaymentMethod.BKASH, amount: '500.00' },
    restMethod: PaymentMethod.BKASH,
  },
  {
    zoneSlug: 'eidgah',
    dalaSlug: 'majbani-polaw-dala',
    persons: 8,
    deliveryCharge: '180.00',
    rider: 'Rifat',
    restMethod: PaymentMethod.CASH,
  },
  {
    zoneSlug: 'hathazari',
    dalaSlug: 'double-khandani-dala',
    persons: 10,
    deliveryCharge: '350.00',
    rider: 'Ariyan',
    restMethod: PaymentMethod.NAGAD,
  },
  {
    zoneSlug: 'doniyalpara',
    dalaSlug: 'othity-appayan-dala',
    persons: 4,
    deliveryCharge: '150.00',
    rider: 'Irfan',
    restMethod: PaymentMethod.CASH,
  },
  {
    zoneSlug: 'rahmatganj',
    dalaSlug: 'beef-shahi-dala',
    persons: 2,
    deliveryCharge: '100.00',
    rider: 'Rocky',
    restMethod: PaymentMethod.BKASH,
  },
  {
    zoneSlug: 'lalkhan-bazar',
    dalaSlug: 'khandani-dala',
    persons: 6,
    deliveryCharge: '150.00',
    rider: 'Rifat',
    advance: { method: PaymentMethod.CASH, amount: '1000.00' },
    restMethod: PaymentMethod.CASH,
  },
];

export function demoCustomerPhone(index: number): string {
  return `017${String(index + 1).padStart(8, '0')}`;
}

/**
 * Opening quantities from the owner's stock sheet, plus one day of movements for Chicken Roast: the sample
 * row in business-rules.md §4.3 (13 + 160 − 63 = 110).
 */
export const DEMO_STOCK = {
  openings: [
    { itemSlug: 'chicken-roast', quantity: '13.000' },
    { itemSlug: 'chini-gura', quantity: '11.700' },
  ],
  chickenRoast: {
    itemSlug: 'chicken-roast',
    purchased: '160.000',
    consumed: '63.000',
    closing: '110.000',
  },
} as const;

/** Marks rows created by the demo seed so a rerun finds them instead of adding more. */
export const DEMO_NOTE = 'demo-seed';
