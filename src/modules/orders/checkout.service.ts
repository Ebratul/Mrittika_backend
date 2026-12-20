import { HttpStatus, Injectable } from '@nestjs/common';

import type { CustomerPrincipal } from '../../common/auth/principal.js';
import { AppError } from '../../common/errors/app-error.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import { pick, pickOptional } from '../../common/i18n/locale.js';
import { Clock } from '../../common/time/clock.js';
import { OrderSource, OrderStatus, Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { SettingsService } from '../content/settings.service.js';
import { CustomersService } from '../customers/customer.service.js';
import { NotificationsService } from '../notifications/notification.service.js';
import { IdempotencyService } from './idempotency.service.js';
import { assertLeadTime, earliestAllowed } from './lead-time.js';
import { OrderFactory } from './order.factory.js';
import type {
  CheckoutBody,
  CheckoutResponse,
  IdempotentResult,
  LeadTimeRules,
  QuoteBody,
  QuoteResponse,
} from './order.interface.js';
import { type PricedCart, type PricedLine, PricingService } from './pricing.service.js';
import { PublicLimitsService } from './public-limits.service.js';

function quoteLine(line: PricedLine, locale: 'bn' | 'en') {
  return {
    productId: line.productId,
    variantId: line.variantId,
    setMenuId: line.setMenuId,
    nameBn: line.nameBn,
    nameEn: line.nameEn,
    name: pick(locale, line.nameBn, line.nameEn),
    variantLabelBn: line.variantLabelBn,
    variantLabelEn: line.variantLabelEn,
    variantLabel: pickOptional(locale, line.variantLabelBn, line.variantLabelEn),
    persons: line.persons,
    quantity: line.quantity,
    unitPrice: line.unitPrice.toFixed(2),
    lineTotal: line.lineTotal.toFixed(2),
  };
}

@Injectable()
export class CheckoutService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pricing: PricingService,
    private readonly factory: OrderFactory,
    private readonly settings: SettingsService,
    private readonly customers: CustomersService,
    private readonly idempotency: IdempotencyService,
    private readonly notifications: NotificationsService,
    private readonly limits: PublicLimitsService,
    private readonly clock: Clock,
  ) {}

  /** Site lead time, raised by any product that needs longer (Product.minLeadHours). */
  private async rules(cart: PricedCart): Promise<LeadTimeRules> {
    const values = await this.settings.values(['order.minLeadHours', 'order.sameDayAllowed']);
    return {
      minLeadHours: Math.max(Number(values['order.minLeadHours']), cart.productLeadHours),
      sameDayAllowed: values['order.sameDayAllowed'] === true,
    };
  }

  async quote(body: QuoteBody, locale: 'bn' | 'en'): Promise<QuoteResponse> {
    const cart = await this.pricing.price(body.items);
    const rules = await this.rules(cart);
    const now = this.clock.now();
    if (body.scheduledAt) assertLeadTime(new Date(body.scheduledAt), now, rules);
    return {
      items: cart.lines.map((line) => quoteLine(line, locale)),
      subtotal: cart.subtotal.toFixed(2),
      deliveryChargePending: true,
      earliestScheduledAt: earliestAllowed(now, rules).toISOString(),
      sameDayAllowed: rules.sameDayAllowed,
    };
  }

  /** D1–D3: idempotent, re-priced, lead-time checked; delivery charge stays pending (business-rules §2.1). */
  place(
    body: CheckoutBody,
    idempotencyKey: string,
    principal: CustomerPrincipal | undefined,
  ): Promise<IdempotentResult<CheckoutResponse>> {
    return this.idempotency.run(
      'checkout',
      idempotencyKey,
      { body, customer: principal?.id ?? null },
      async () => {
        await this.limits.order(body.contact.phone);
        const cart = await this.pricing.price(body.items);
        if (!cart.subtotal.equals(new Prisma.Decimal(body.expectedSubtotal))) {
          throw new AppError(
            ErrorCode.PRICE_CHANGED,
            'Prices have changed since you added these items',
            HttpStatus.CONFLICT,
            {
              subtotal: cart.subtotal.toFixed(2),
              items: cart.lines.map((line) => quoteLine(line, body.locale)),
            },
          );
        }
        assertLeadTime(new Date(body.scheduledAt), this.clock.now(), await this.rules(cart));

        const customerId =
          principal?.id ?? (await this.guestCustomer(body.contact.phone, body.contact.name));
        const order = await this.prisma.$transaction((tx) =>
          this.factory.create(tx, {
            customerId,
            contactName: body.contact.name,
            contactPhone: body.contact.phone,
            zoneId: body.zoneId,
            addressLine: body.address.line,
            landmark: body.address.landmark ?? null,
            scheduledAt: new Date(body.scheduledAt),
            notes: body.notes ?? null,
            source: OrderSource.WEB,
            locale: body.locale,
            cart,
            paymentIntent: body.paymentIntent,
            paymentTrxId: body.trxId ?? null,
            deliveryCharge: null,
            createdById: null,
            eventBookingId: null,
          }),
        );
        await this.notifications.order('order.received', order.id);
        return {
          orderNo: order.orderNo,
          status: OrderStatus.PENDING_CONFIRMATION,
          subtotal: cart.subtotal.toFixed(2),
          total: cart.subtotal.toFixed(2),
          deliveryChargePending: true,
          trackingPath: `/track?orderNo=${order.orderNo}`,
        };
      },
    );
  }

  private async guestCustomer(phone: string, name: string): Promise<string> {
    const customer = await this.customers.upsertGuestByPhone(phone, name);
    if (customer.isBlocked || customer.deletedAt) {
      throw new AppError(
        ErrorCode.UNPROCESSABLE,
        'This phone number cannot order online; please call us',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }
    return customer.id;
  }
}
