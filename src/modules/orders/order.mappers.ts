import { type Locale, pick, pickOptional } from '../../common/i18n/locale.js';
import { formatTaka } from '../../common/i18n/money.js';
import type { OrderItem, Payment, Prisma } from '../../generated/prisma/client.js';
import { whatsappLink } from '../notifications/whatsapp.js';
import { orderTotal, paymentSummary, refundable } from './order-money.js';
import type {
  AdminOrderDto,
  AdminOrderListItem,
  CustomerOrderSummary,
  KitchenOrderDto,
  OrderLineDto,
  PaymentDto,
  RiderDeliveryDto,
  TrackingDto,
} from './orders.schemas.js';

/** As stored in Order.addressSnapshot at checkout. */
export interface AddressSnapshot {
  zoneNameBn: string | null;
  zoneNameEn: string | null;
  addressLine: string;
  landmark: string | null;
}

export function readAddress(value: Prisma.JsonValue): AddressSnapshot {
  const raw = (value ?? {}) as Partial<AddressSnapshot>;
  return {
    zoneNameBn: raw.zoneNameBn ?? null,
    zoneNameEn: raw.zoneNameEn ?? null,
    addressLine: raw.addressLine ?? '',
    landmark: raw.landmark ?? null,
  };
}

const LIVE_PAYMENTS = { where: { deletedAt: null }, orderBy: { receivedAt: 'asc' } } as const;

export const LIST_INCLUDE = {
  rider: { select: { name: true } },
  payments: LIVE_PAYMENTS,
  _count: { select: { items: true } },
} as const;
export type ListRow = Prisma.OrderGetPayload<{ include: typeof LIST_INCLUDE }>;

export const DETAIL_INCLUDE = {
  items: { orderBy: { createdAt: 'asc' } },
  payments: { ...LIVE_PAYMENTS, include: { receivedBy: { select: { id: true, name: true } } } },
  statusHistory: {
    orderBy: { createdAt: 'asc' },
    include: { changedBy: { select: { id: true, name: true } } },
  },
  customer: { select: { id: true, phone: true, name: true } },
  rider: { select: { id: true, name: true, phone: true } },
  zone: { select: { suggestedCharge: true } },
  createdBy: { select: { id: true, name: true } },
  _count: { select: { items: true } },
} as const;
export type DetailRow = Prisma.OrderGetPayload<{ include: typeof DETAIL_INCLUDE }>;

type MoneyRow = Pick<ListRow, 'subtotal' | 'discount' | 'deliveryCharge'> & {
  payments: Pick<Payment, 'amount' | 'refundOfId'>[];
};

export function moneyOf(order: MoneyRow) {
  const total = orderTotal(order.subtotal, order.discount, order.deliveryCharge);
  const summary = paymentSummary(total, order.payments);
  return {
    subtotal: order.subtotal.toFixed(2),
    discount: order.discount.toFixed(2),
    deliveryCharge: order.deliveryCharge?.toFixed(2) ?? null,
    deliveryChargePending: order.deliveryCharge === null,
    total: total.toFixed(2),
    paid: summary.paid.toFixed(2),
    due: summary.due.toFixed(2),
    paymentStatus: summary.status,
  };
}

export function toLine(item: OrderItem, locale: Locale): OrderLineDto {
  return {
    id: item.id,
    productId: item.productId,
    variantId: item.variantId,
    setMenuId: item.setMenuId,
    nameBn: item.nameBn,
    nameEn: item.nameEn,
    name: pick(locale, item.nameBn, item.nameEn),
    variantLabelBn: item.variantLabelBn,
    variantLabelEn: item.variantLabelEn,
    variantLabel: pickOptional(locale, item.variantLabelBn, item.variantLabelEn),
    persons: item.persons,
    quantity: item.quantity,
    unitPrice: item.unitPrice.toFixed(2),
    lineTotal: item.lineTotal.toFixed(2),
  };
}

export function toPayment(
  payment: Payment & { receivedBy: { id: string; name: string } | null },
  all: readonly Payment[],
): PaymentDto {
  const refunds = all.filter((candidate) => candidate.refundOfId === payment.id);
  return {
    id: payment.id,
    method: payment.method,
    amount: payment.amount.toFixed(2),
    isAdvance: payment.isAdvance,
    trxId: payment.trxId,
    receivedAt: payment.receivedAt.toISOString(),
    receivedBy: payment.receivedBy,
    note: payment.note,
    refundOfId: payment.refundOfId,
    refundable: payment.refundOfId ? '0.00' : refundable(payment.amount, refunds).toFixed(2),
    createdAt: payment.createdAt.toISOString(),
  };
}

function zoneName(address: AddressSnapshot, locale: Locale): string | null {
  return pickOptional(locale, address.zoneNameBn, address.zoneNameEn);
}

export function toListItem(row: ListRow): AdminOrderListItem {
  return {
    id: row.id,
    orderNo: row.orderNo,
    status: row.status,
    source: row.source,
    createdAt: row.createdAt.toISOString(),
    scheduledAt: row.scheduledAt?.toISOString() ?? null,
    contactName: row.contactName,
    contactPhone: row.contactPhone,
    zoneName: zoneName(readAddress(row.addressSnapshot), 'bn'),
    riderName: row.rider?.name ?? null,
    itemCount: row._count.items,
    ...moneyOf(row),
  };
}

/** The text staff send over WhatsApp: order number, lines and the total so far. */
function whatsappSummary(row: DetailRow): string {
  const money = moneyOf(row);
  const lines = row.items.map(
    (item) =>
      `• ${item.nameBn}${item.variantLabelBn ? ` (${item.variantLabelBn})` : ''} × ${String(item.quantity)}`,
  );
  const total = money.deliveryChargePending
    ? `খাবার ${formatTaka(money.subtotal, 'bn')}, ডেলিভারি চার্জ পরে জানানো হবে`
    : `সর্বমোট ${formatTaka(money.total, 'bn')}, বাকি ${formatTaka(money.due, 'bn')}`;
  return [`মৃত্তিকা অর্ডার ${row.orderNo}`, ...lines, total].join('\n');
}

export function toAdminOrder(row: DetailRow): AdminOrderDto {
  const address = readAddress(row.addressSnapshot);
  return {
    ...toListItem(row),
    customer: row.customer,
    address: {
      zoneNameBn: address.zoneNameBn,
      zoneNameEn: address.zoneNameEn,
      line: address.addressLine,
      landmark: address.landmark,
    },
    zoneId: row.zoneId,
    suggestedCharge: row.zone?.suggestedCharge.toFixed(2) ?? null,
    notes: row.notes,
    paymentIntent: row.paymentIntent,
    paymentTrxId: row.paymentTrxId,
    rider: row.rider,
    cancelReason: row.cancelReason,
    confirmedAt: row.confirmedAt?.toISOString() ?? null,
    deliveredAt: row.deliveredAt?.toISOString() ?? null,
    cancelledAt: row.cancelledAt?.toISOString() ?? null,
    createdBy: row.createdBy,
    eventBookingId: row.eventBookingId,
    items: row.items.map((item) => toLine(item, 'bn')),
    payments: row.payments.map((payment) => toPayment(payment, row.payments)),
    history: row.statusHistory.map((entry) => ({
      fromStatus: entry.fromStatus,
      toStatus: entry.toStatus,
      note: entry.note,
      changedBy: entry.changedBy,
      at: entry.createdAt.toISOString(),
    })),
    whatsappLink: whatsappLink(row.contactPhone, whatsappSummary(row)),
  };
}

export const TRACKING_INCLUDE = {
  items: { orderBy: { createdAt: 'asc' } },
  payments: LIVE_PAYMENTS,
  statusHistory: { orderBy: { createdAt: 'asc' }, select: { toStatus: true, createdAt: true } },
} as const;
export type TrackingRow = Prisma.OrderGetPayload<{ include: typeof TRACKING_INCLUDE }>;

export function toTracking(row: TrackingRow, locale: Locale): TrackingDto {
  return {
    orderNo: row.orderNo,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    scheduledAt: row.scheduledAt?.toISOString() ?? null,
    zoneName: zoneName(readAddress(row.addressSnapshot), locale),
    timeline: row.statusHistory.map((entry) => ({
      status: entry.toStatus,
      at: entry.createdAt.toISOString(),
    })),
    items: row.items.map((item) => {
      const {
        id: _id,
        productId: _p,
        variantId: _v,
        setMenuId: _s,
        ...line
      } = toLine(item, locale);
      return line;
    }),
    ...moneyOf(row),
  };
}

export function toCustomerSummary(row: ListRow): CustomerOrderSummary {
  const money = moneyOf(row);
  return {
    orderNo: row.orderNo,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    scheduledAt: row.scheduledAt?.toISOString() ?? null,
    itemCount: row._count.items,
    total: money.total,
    deliveryChargePending: money.deliveryChargePending,
    paymentStatus: money.paymentStatus,
  };
}

export const KITCHEN_INCLUDE = { items: { orderBy: { createdAt: 'asc' } } } as const;
export type KitchenRow = Prisma.OrderGetPayload<{ include: typeof KITCHEN_INCLUDE }>;

export function toKitchen(row: KitchenRow): KitchenOrderDto {
  return {
    id: row.id,
    orderNo: row.orderNo,
    status: row.status,
    scheduledAt: row.scheduledAt?.toISOString() ?? null,
    zoneName: zoneName(readAddress(row.addressSnapshot), 'bn'),
    notes: row.notes,
    items: row.items.map((item) => ({
      nameBn: item.nameBn,
      variantLabelBn: item.variantLabelBn,
      persons: item.persons,
      quantity: item.quantity,
    })),
  };
}

export const RIDER_INCLUDE = {
  items: { orderBy: { createdAt: 'asc' } },
  payments: LIVE_PAYMENTS,
} as const;
export type RiderRow = Prisma.OrderGetPayload<{ include: typeof RIDER_INCLUDE }>;

export function toRiderDelivery(row: RiderRow): RiderDeliveryDto {
  const address = readAddress(row.addressSnapshot);
  const money = moneyOf(row);
  return {
    id: row.id,
    orderNo: row.orderNo,
    status: row.status,
    scheduledAt: row.scheduledAt?.toISOString() ?? null,
    contactName: row.contactName,
    contactPhone: row.contactPhone,
    address: {
      zoneName: zoneName(address, 'bn'),
      line: address.addressLine,
      landmark: address.landmark,
    },
    items: row.items.map((item) => ({
      nameBn: item.nameBn,
      variantLabelBn: item.variantLabelBn,
      quantity: item.quantity,
    })),
    total: money.total,
    paid: money.paid,
    due: money.due,
  };
}
