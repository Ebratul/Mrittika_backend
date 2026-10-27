import { HttpStatus, Injectable } from '@nestjs/common';

import { AppError } from '../../common/errors/app-error.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import type { Locale } from '../../common/i18n/locale.js';
import {
  OrderSource,
  OrderStatus,
  type PaymentIntent,
  Prisma,
} from '../../generated/prisma/client.js';
import type { AddressSnapshot } from './order.mappers.js';
import { orderTotal, ZERO } from './order-money.js';
import type { PricedCart } from './pricing.service.js';

type Tx = Prisma.TransactionClient;

const ORDER_NO_COUNTER = 'orderNo';

export interface NewOrder {
  customerId: string;
  contactName: string;
  contactPhone: string;
  zoneId: string;
  addressLine: string;
  landmark: string | null;
  scheduledAt: Date;
  notes: string | null;
  source: OrderSource;
  locale: Locale;
  cart: PricedCart;
  paymentIntent: PaymentIntent | null;
  paymentTrxId: string | null;
  deliveryCharge: Prisma.Decimal | null;
  createdById: string | null;
  eventBookingId: string | null;
}

function zoneNotServed(): AppError {
  return new AppError(
    ErrorCode.UNPROCESSABLE,
    'We do not deliver to this area',
    HttpStatus.UNPROCESSABLE_ENTITY,
    [{ path: 'zoneId', message: 'not an active delivery zone' }],
  );
}

/** The one place orders are inserted: number, lines, totals and the first history entry. */
@Injectable()
export class OrderFactory {
  /**
   * Next MCS-000001-style number. The UPDATE locks the counter row until the transaction ends, so parallel
   * checkouts get distinct, gap-free numbers in commit order; the INSERT covers a database without seed.
   */
  private async nextOrderNo(tx: Tx): Promise<string> {
    const [row] = await tx.$queryRaw<{ value: number }[]>`
      INSERT INTO "Counter" ("id", "key", "value", "createdAt", "updatedAt")
      VALUES (gen_random_uuid(), ${ORDER_NO_COUNTER}, 1, now(), now())
      ON CONFLICT ("key") DO UPDATE SET "value" = "Counter"."value" + 1, "updatedAt" = now()
      RETURNING "value"`;
    if (!row) throw new Error('order number counter returned no row');
    return `MCS-${String(row.value).padStart(6, '0')}`;
  }

  async create(tx: Tx, input: NewOrder): Promise<{ id: string; orderNo: string }> {
    const zone = await tx.deliveryZone.findUnique({ where: { id: input.zoneId } });
    if (!zone?.isActive || zone.deletedAt) throw zoneNotServed();
    const address: AddressSnapshot = {
      zoneNameBn: zone.nameBn,
      zoneNameEn: zone.nameEn,
      addressLine: input.addressLine,
      landmark: input.landmark,
    };
    const orderNo = await this.nextOrderNo(tx);
    const order = await tx.order.create({
      data: {
        orderNo,
        customerId: input.customerId,
        addressSnapshot: address as unknown as Prisma.InputJsonValue,
        zoneId: zone.id,
        contactName: input.contactName,
        contactPhone: input.contactPhone,
        scheduledAt: input.scheduledAt,
        notes: input.notes,
        source: input.source,
        locale: input.locale,
        subtotal: input.cart.subtotal,
        deliveryCharge: input.deliveryCharge,
        discount: ZERO,
        total: orderTotal(input.cart.subtotal, ZERO, input.deliveryCharge),
        paymentIntent: input.paymentIntent,
        paymentTrxId: input.paymentTrxId,
        createdById: input.createdById,
        eventBookingId: input.eventBookingId,
        items: { create: input.cart.lines },
        statusHistory: {
          create: {
            fromStatus: null,
            toStatus: OrderStatus.PENDING_CONFIRMATION,
            changedById: input.createdById,
          },
        },
      },
      select: { id: true, orderNo: true },
    });
    return order;
  }
}
