import { randomBytes } from 'node:crypto';

import { HttpStatus, Injectable, Logger } from '@nestjs/common';

import { AppError } from '../../common/errors/app-error.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import { Clock } from '../../common/time/clock.js';
import { AppConfig } from '../../config/app-config.js';
import {
  type OnlinePayment,
  OnlinePaymentStatus,
  OrderStatus,
  PaymentMethod,
  Prisma,
} from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { paymentSummary, ZERO } from '../orders/order-money.js';
import { PaymentsService } from '../orders/payments.service.js';
import { TrackingService } from '../orders/tracking.service.js';
import { BkashClient, unavailable } from './bkash.client.js';
import type {
  BkashCallback,
  BkashStart,
  BkashStarted,
  BkashState,
  PaymentMethods,
  PaymentOutcome,
} from './payment.interface.js';

const OPEN = [OnlinePaymentStatus.CREATED, OnlinePaymentStatus.CAPTURED];

@Injectable()
export class OnlinePaymentsService {
  private readonly logger = new Logger(OnlinePaymentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly bkash: BkashClient,
    private readonly payments: PaymentsService,
    private readonly tracking: TrackingService,
    private readonly config: AppConfig,
    private readonly clock: Clock,
  ) {}

  methods(): PaymentMethods {
    const online = this.bkash.configured;
    return { bkash: { online, demo: online && this.bkash.demo } };
  }

  /** Opens a bKash payment for what is due now; a delivery charge set later is collected on delivery. */
  async start(body: BkashStart, ip: string | null): Promise<BkashStarted> {
    if (!this.bkash.configured) throw unavailable();
    const orderId = await this.tracking.orderId(body.orderNo, body.phone, ip);
    await this.finishOpen(orderId);
    const { due, status } = await this.money(orderId);
    if (status === OrderStatus.CANCELLED) {
      throw new AppError(
        ErrorCode.CONFLICT,
        'This order was cancelled and cannot be paid',
        HttpStatus.CONFLICT,
      );
    }
    if (due.lte(ZERO)) return { redirectUrl: null };
    const amount = due.toFixed(2);
    const { paymentId, url } = await this.bkash.create({
      amount,
      // Unique per attempt; the order number stays readable in bKash's merchant panel.
      invoice: `${body.orderNo}-${randomBytes(3).toString('hex')}`,
      reference: body.orderNo,
      callbackUrl: this.callbackUrl(),
    });
    await this.prisma.onlinePayment.create({
      data: { orderId, gatewayPaymentId: paymentId, amount },
    });
    return { redirectUrl: url };
  }

  /**
   * The customer's browser returning from bKash. Its `status` is only a hint: money counts when bKash's own
   * API confirms it. Returns the page to show.
   */
  async callback(query: BkashCallback): Promise<string> {
    const site = this.config.get('SITE_URL') ?? '';
    const payment = await this.prisma.onlinePayment.findUnique({
      where: { gatewayPaymentId: query.paymentID },
      include: { order: { select: { orderNo: true, locale: true } } },
    });
    if (!payment) return `${site}/`;
    const outcome = await this.outcome(payment, query.status);
    const { orderNo, locale } = payment.order;
    return `${site}/${locale}/order/${encodeURIComponent(orderNo)}?payment=${outcome}`;
  }

  private async outcome(payment: OnlinePayment, status: string): Promise<PaymentOutcome> {
    if (payment.status === OnlinePaymentStatus.COMPLETED) return 'success';
    if (status === 'success') return this.execute(payment);
    const cancelled = status === 'cancel';
    await this.prisma.onlinePayment.updateMany({
      where: { id: payment.id, status: OnlinePaymentStatus.CREATED },
      data: { status: cancelled ? OnlinePaymentStatus.CANCELLED : OnlinePaymentStatus.FAILED },
    });
    return cancelled ? 'cancelled' : 'failed';
  }

  private async execute(payment: OnlinePayment): Promise<PaymentOutcome> {
    if (payment.status === OnlinePaymentStatus.CAPTURED)
      return this.settle(payment, await this.bkash.status(payment.gatewayPaymentId));
    // Nothing is taken for an order that was cancelled or paid while the customer was on bKash's page.
    const { due, status } = await this.money(payment.orderId);
    if (status === OrderStatus.CANCELLED || payment.amount.gt(due)) {
      // Unless an earlier callback has just taken it.
      const state = await this.bkash.status(payment.gatewayPaymentId);
      return this.settle(payment, state);
    }
    return this.settle(payment, await this.bkash.execute(payment.gatewayPaymentId));
  }

  /** Records a captured payment on its order exactly once, however often it is called. */
  private async settle(payment: OnlinePayment, state: BkashState | null): Promise<PaymentOutcome> {
    const { id, orderId, gatewayPaymentId } = payment;
    if (state === null) return 'pending';
    if (!state.completed) {
      await this.prisma.onlinePayment.updateMany({
        where: { id, status: OnlinePaymentStatus.CREATED },
        data: { status: OnlinePaymentStatus.FAILED },
      });
      return 'failed';
    }
    const { trxId, amount } = state;
    await this.prisma.onlinePayment.updateMany({
      where: { id, status: { not: OnlinePaymentStatus.COMPLETED } },
      data: { status: OnlinePaymentStatus.CAPTURED, trxId },
    });
    if (!payment.amount.equals(new Prisma.Decimal(amount))) {
      this.logger.error(`bKash ${gatewayPaymentId} took ${amount}, expected another amount`);
      return 'pending';
    }
    try {
      await this.payments.record(orderId, {
        method: PaymentMethod.BKASH,
        amount,
        isAdvance: true,
        trxId,
        receivedAt: this.clock.now(),
        note: this.bkash.demo ? 'bKash online (demo)' : 'bKash online',
        receivedById: null,
      });
    } catch (error) {
      // A repeated callback finds its own row; anything else leaves money to be placed by hand.
      const recorded = await this.prisma.payment.count({
        where: { orderId, method: PaymentMethod.BKASH, trxId, deletedAt: null },
      });
      if (recorded === 0) {
        this.logger.error(
          `bKash ${gatewayPaymentId} (TrxID ${trxId}) was paid but not recorded: ${error instanceof Error ? error.message : 'unknown error'}`,
        );
        return 'pending';
      }
    }
    await this.prisma.onlinePayment.update({
      where: { id },
      data: { status: OnlinePaymentStatus.COMPLETED },
    });
    return 'success';
  }

  /** Before asking for money again, finds out about payments whose answer never arrived. */
  private async finishOpen(orderId: string): Promise<void> {
    const open = await this.prisma.onlinePayment.findMany({
      where: { orderId, status: { in: OPEN } },
      orderBy: { createdAt: 'desc' },
      take: 3,
    });
    for (const payment of open) {
      const state = await this.bkash.status(payment.gatewayPaymentId);
      if (state?.completed) await this.settle(payment, state);
      // Money is out there and not on the order: asking for it again would take it twice.
      const now = await this.prisma.onlinePayment.findUniqueOrThrow({ where: { id: payment.id } });
      if (now.status === OnlinePaymentStatus.CAPTURED) {
        throw new AppError(
          ErrorCode.CONFLICT,
          'A payment for this order is still being checked; please call us',
          HttpStatus.CONFLICT,
        );
      }
    }
  }

  private async money(orderId: string): Promise<{ due: Prisma.Decimal; status: OrderStatus }> {
    const order = await this.prisma.order.findUniqueOrThrow({
      where: { id: orderId },
      select: {
        total: true,
        status: true,
        payments: { where: { deletedAt: null }, select: { amount: true, refundOfId: true } },
      },
    });
    return { due: paymentSummary(order.total, order.payments).due, status: order.status };
  }

  private callbackUrl(): string {
    const origin =
      this.config.get('API_PUBLIC_URL') ?? `http://localhost:${String(this.config.get('PORT'))}`;
    return `${origin}/${this.config.get('API_PREFIX')}/v1/payments/bkash/callback`;
  }
}
