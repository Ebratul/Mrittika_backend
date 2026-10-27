import { HttpStatus, Injectable } from '@nestjs/common';

import { AppError } from '../../common/errors/app-error.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import { Clock } from '../../common/time/clock.js';
import { OrderStatus, PaymentMethod, Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditContext } from '../audit/audit-context.js';
import { toPayment } from './order.mappers.js';
import { orderTotal, paymentSummary, refundable } from './order-money.js';
import { lockOrder, orderNotFound, refreshTotals } from './order-totals.js';
import type { PaymentCreate, PaymentDto, RefundBody } from './orders.schemas.js';

type Tx = Prisma.TransactionClient;

const RECEIVED_BY = { receivedBy: { select: { id: true, name: true } } } as const;

function exceedsDue(due: Prisma.Decimal): AppError {
  return new AppError(
    ErrorCode.PAYMENT_EXCEEDS_DUE,
    `The payment is more than the ${due.toFixed(2)} still due`,
    HttpStatus.UNPROCESSABLE_ENTITY,
    { due: due.toFixed(2) },
  );
}

function trxTaken(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

export interface NewPayment {
  method: PaymentMethod;
  amount: string;
  isAdvance: boolean;
  trxId: string | null;
  receivedAt: Date;
  note: string | null;
  receivedById: string;
}

@Injectable()
export class PaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditContext,
    private readonly clock: Clock,
  ) {}

  async list(orderId: string): Promise<PaymentDto[]> {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: {
        payments: {
          where: { deletedAt: null },
          orderBy: { receivedAt: 'asc' },
          include: RECEIVED_BY,
        },
      },
    });
    if (!order) throw orderNotFound();
    return order.payments.map((payment) => toPayment(payment, order.payments));
  }

  private async due(tx: Tx, orderId: string): Promise<Prisma.Decimal> {
    const order = await tx.order.findUniqueOrThrow({
      where: { id: orderId },
      include: {
        payments: { where: { deletedAt: null }, select: { amount: true, refundOfId: true } },
      },
    });
    if (order.status === OrderStatus.CANCELLED) {
      throw new AppError(
        ErrorCode.CONFLICT,
        'A cancelled order takes refunds only',
        HttpStatus.CONFLICT,
      );
    }
    return paymentSummary(
      orderTotal(order.subtotal, order.discount, order.deliveryCharge),
      order.payments,
    ).due;
  }

  /** Paid may never pass the total (provisional while the delivery charge is pending). */
  async record(orderId: string, payment: NewPayment): Promise<PaymentDto> {
    try {
      const created = await this.prisma.$transaction(async (tx) => {
        await lockOrder(tx, orderId);
        const amount = new Prisma.Decimal(payment.amount);
        const due = await this.due(tx, orderId);
        if (amount.gt(due)) throw exceedsDue(due);
        const row = await tx.payment.create({ data: { ...payment, orderId, amount } });
        await refreshTotals(tx, orderId);
        return row;
      });
      this.audit.setEntityId(created.id);
      return await this.one(orderId, created.id);
    } catch (error) {
      if (trxTaken(error)) {
        throw new AppError(
          ErrorCode.CONFLICT,
          'This transaction id is already recorded',
          HttpStatus.CONFLICT,
          [{ path: 'trxId', message: 'already used for this method' }],
        );
      }
      throw error;
    }
  }

  add(orderId: string, body: PaymentCreate, staffId: string): Promise<PaymentDto> {
    return this.record(orderId, {
      method: body.method,
      amount: body.amount,
      isAdvance: body.isAdvance ?? false,
      trxId: body.trxId ?? null,
      receivedAt: body.receivedAt ? new Date(body.receivedAt) : this.clock.now(),
      note: body.note ?? null,
      receivedById: staffId,
    });
  }

  /** A negative row against one payment, never more than is left of it (business-rules §2.2). */
  async refund(
    orderId: string,
    paymentId: string,
    body: RefundBody,
    staffId: string,
  ): Promise<PaymentDto> {
    const created = await this.prisma.$transaction(async (tx) => {
      await lockOrder(tx, orderId);
      const original = await tx.payment.findFirst({
        where: { id: paymentId, orderId, deletedAt: null, refundOfId: null },
        include: { refunds: { where: { deletedAt: null }, select: { amount: true } } },
      });
      if (!original) {
        throw new AppError(ErrorCode.NOT_FOUND, 'Payment not found', HttpStatus.NOT_FOUND);
      }
      const left = refundable(original.amount, original.refunds);
      const amount = new Prisma.Decimal(body.amount);
      if (amount.gt(left)) {
        throw new AppError(
          ErrorCode.UNPROCESSABLE,
          `At most ${left.toFixed(2)} of this payment can be refunded`,
          HttpStatus.UNPROCESSABLE_ENTITY,
          { refundable: left.toFixed(2) },
        );
      }
      const row = await tx.payment.create({
        data: {
          orderId,
          method: original.method,
          amount: amount.negated(),
          refundOfId: original.id,
          // A refunded advance nets out of the cash book's Advance column like its method column.
          isAdvance: original.isAdvance,
          receivedAt: this.clock.now(),
          receivedById: staffId,
          note: body.note ?? null,
        },
      });
      await refreshTotals(tx, orderId);
      return row;
    });
    this.audit.setEntityId(created.id);
    return this.one(orderId, created.id);
  }

  private async one(orderId: string, paymentId: string): Promise<PaymentDto> {
    const payments = await this.list(orderId);
    const payment = payments.find((candidate) => candidate.id === paymentId);
    if (!payment) throw new Error('payment vanished after insert');
    return payment;
  }
}
