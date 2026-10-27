import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';

import type { Locale } from '../../common/i18n/locale.js';
import { AppConfig } from '../../config/app-config.js';
import { NotificationChannel, type Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { RateWindowService } from '../../redis/rate-window.service.js';
import { orderTotal, paymentSummary } from '../orders/order-money.js';
import { EMAIL_PROVIDER, type EmailProvider } from './email.provider.js';
import { NotificationQueue } from './notification.queue.js';
import type { NotificationPayload } from './notification.sender.js';
import type { TemplateKey, TemplateVars } from './templates.js';

type OrderEvent = Extract<TemplateKey, `order.${string}`>;

// Anyone can place an order or booking for any phone number; past this many confirmations an hour across
// the site, a script is spending the SMS budget. The order itself is still saved.
const PUBLIC_TRIGGERED: ReadonlySet<TemplateKey> = new Set(['order.received', 'booking.received']);
const PUBLIC_MESSAGES_PER_HOUR = 300;
const HOUR_MS = 60 * 60_000;
type BookingEvent = Extract<TemplateKey, `booking.${string}`>;

/** Short reference for a booking in messages; bookings have no counter of their own. */
export function bookingRef(id: string): string {
  return `B-${id.replace(/-/g, '').slice(-6).toUpperCase()}`;
}

/**
 * Writes Notification rows (the outbox) and queues them. Called after the business change has committed;
 * a failure here is logged and never undoes the order, and the startup sweep sends what was left.
 */
@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly queue: NotificationQueue,
    private readonly config: AppConfig,
    private readonly windows: RateWindowService,
    @Inject(EMAIL_PROVIDER) private readonly email: EmailProvider | null,
    @InjectPinoLogger(NotificationsService.name) private readonly logger: PinoLogger,
  ) {}

  private trackUrl(orderNo: string): string | null {
    const site = this.config.get('SITE_URL');
    return site ? `${site}/track?orderNo=${orderNo}` : null;
  }

  async order(event: OrderEvent, orderId: string): Promise<void> {
    try {
      const order = await this.prisma.order.findUniqueOrThrow({
        where: { id: orderId },
        include: {
          customer: { select: { email: true } },
          rider: { select: { name: true, phone: true } },
          payments: { where: { deletedAt: null }, select: { amount: true, refundOfId: true } },
        },
      });
      const total = orderTotal(order.subtotal, order.discount, order.deliveryCharge);
      const vars: { [K in OrderEvent]: TemplateVars[K] } = {
        'order.received': {
          orderNo: order.orderNo,
          subtotal: order.subtotal.toFixed(2),
          trackUrl: this.trackUrl(order.orderNo),
        },
        'order.confirmed': {
          orderNo: order.orderNo,
          deliveryCharge: order.deliveryCharge?.toFixed(2) ?? '0.00',
          total: total.toFixed(2),
          trackUrl: this.trackUrl(order.orderNo),
        },
        'order.out_for_delivery': {
          orderNo: order.orderNo,
          riderName: order.rider?.name ?? null,
          riderPhone: order.rider?.phone ?? null,
          due: paymentSummary(total, order.payments).due.toFixed(2),
        },
        'order.delivered': { orderNo: order.orderNo },
      };
      await this.write(event, order.locale, vars[event], {
        phone: order.contactPhone,
        email: order.customer.email,
        subject: `${order.locale === 'bn' ? 'মৃত্তিকা অর্ডার' : 'Mrittika order'} ${order.orderNo}`,
        orderId: order.id,
      });
    } catch (error) {
      this.logger.error({ err: error, event, orderId }, 'Could not queue order notification');
    }
  }

  async booking<K extends BookingEvent>(
    event: K,
    bookingId: string,
    vars: TemplateVars[K],
  ): Promise<void> {
    try {
      const booking = await this.prisma.eventBooking.findUniqueOrThrow({
        where: { id: bookingId },
        include: { customer: { select: { email: true } }, order: { select: { id: true } } },
      });
      await this.write(event, booking.locale, vars, {
        phone: booking.contactPhone,
        email: booking.customer.email,
        subject: `${booking.locale === 'bn' ? 'মৃত্তিকা অনুষ্ঠান' : 'Mrittika event'} ${bookingRef(booking.id)}`,
        orderId: booking.order?.id ?? null,
      });
    } catch (error) {
      this.logger.error({ err: error, event, bookingId }, 'Could not queue booking notification');
    }
  }

  private async write<K extends TemplateKey>(
    template: K,
    locale: Locale,
    vars: TemplateVars[K],
    target: { phone: string; email: string | null; subject: string; orderId: string | null },
  ): Promise<void> {
    if (PUBLIC_TRIGGERED.has(template)) {
      const hit = await this.windows.tryHit('notify:public', HOUR_MS, PUBLIC_MESSAGES_PER_HOUR);
      if (!hit.allowed) {
        this.logger.warn({ template }, 'Hourly cap on public-triggered messages reached; not sent');
        return;
      }
    }
    const payload: NotificationPayload<K> = { locale, vars, subject: target.subject };
    const channels: { channel: NotificationChannel; to: string }[] = [
      { channel: NotificationChannel.SMS, to: target.phone },
    ];
    if (target.email && this.email)
      channels.push({ channel: NotificationChannel.EMAIL, to: target.email });
    for (const { channel, to } of channels) {
      const row = await this.prisma.notification.create({
        data: {
          channel,
          to,
          template,
          payload: payload as unknown as Prisma.InputJsonValue,
          orderId: target.orderId,
        },
      });
      await this.queue.add(row.id);
    }
  }
}
