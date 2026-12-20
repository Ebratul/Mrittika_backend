import { HttpStatus, Injectable } from '@nestjs/common';

import type { StaffPrincipal } from '../../common/auth/principal.js';
import { Paginated } from '../../common/dto/paginated.js';
import { AppError } from '../../common/errors/app-error.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import { Clock } from '../../common/time/clock.js';
import { dateColumn, dayOf, dhakaDate } from '../../common/time/dhaka.js';
import { daysBetween } from '../../common/time/dhaka.js';
import { assertEntryDay, CORRECTION_DAYS } from '../../common/time/entry-day.js';
import { Prisma, StockMovementType, type Supplier } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditContext } from '../audit/audit-context.js';
import { InventoryService } from '../inventory/inventory.service.js';
import type {
  LedgerDto,
  PurchaseDto,
  PurchaseListQuery,
  PurchaseWrite,
  SupplierCreate,
  SupplierDto,
  SupplierPaymentCreate,
  SupplierPaymentDto,
  SupplierUpdate,
} from './purchase.interface.js';
import { lineTotal } from './purchase-math.js';

type Tx = Prisma.TransactionClient;
type Decimal = Prisma.Decimal;

const ZERO = new Prisma.Decimal(0);

const PURCHASE_INCLUDE = {
  supplier: { select: { id: true, name: true } },
  lines: { orderBy: { createdAt: 'asc' }, include: { item: { select: { nameBn: true } } } },
} as const;
type PurchaseRow = Prisma.PurchaseGetPayload<{ include: typeof PURCHASE_INCLUDE }>;

function notFound(what: string): AppError {
  return new AppError(ErrorCode.NOT_FOUND, `${what} not found`, HttpStatus.NOT_FOUND);
}

@Injectable()
export class PurchasesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditContext,
    private readonly inventory: InventoryService,
    private readonly clock: Clock,
  ) {}

  private today(): string {
    return dhakaDate(this.clock.now());
  }

  private toPurchase(row: PurchaseRow): PurchaseDto {
    return {
      id: row.id,
      date: dayOf(row.date),
      category: row.category,
      supplier: row.supplier,
      total: row.total.toFixed(2),
      paidAmount: row.paidAmount.toFixed(2),
      due: row.total.minus(row.paidAmount).toFixed(2),
      note: row.note,
      editable: daysBetween(dayOf(row.date), this.today()) <= CORRECTION_DAYS,
      lines: row.lines.map((line) => ({
        id: line.id,
        itemId: line.itemId,
        itemNameBn: line.item?.nameBn ?? null,
        description: line.description,
        quantity: line.quantity.toFixed(3),
        unitCost: line.unitCost.toFixed(2),
        lineTotal: line.lineTotal.toFixed(2),
      })),
      createdAt: row.createdAt.toISOString(),
    };
  }

  // ─── Suppliers ───────────────────────────────────────────────────────────────────────────────

  private async dueOf(supplierIds: string[]): Promise<Map<string, Decimal>> {
    const [purchases, payments] = await Promise.all([
      this.prisma.db.purchase.groupBy({
        by: ['supplierId'],
        where: { supplierId: { in: supplierIds } },
        _sum: { total: true, paidAmount: true },
      }),
      this.prisma.db.supplierPayment.groupBy({
        by: ['supplierId'],
        where: { supplierId: { in: supplierIds } },
        _sum: { amount: true },
      }),
    ]);
    const due = new Map(supplierIds.map((id) => [id, ZERO]));
    for (const group of purchases)
      if (group.supplierId)
        due.set(group.supplierId, (group._sum.total ?? ZERO).minus(group._sum.paidAmount ?? ZERO));
    for (const group of payments)
      due.set(
        group.supplierId,
        (due.get(group.supplierId) ?? ZERO).minus(group._sum.amount ?? ZERO),
      );
    return due;
  }

  private toSupplier(row: Supplier, due: Decimal): SupplierDto {
    return {
      id: row.id,
      name: row.name,
      phone: row.phone,
      notes: row.notes,
      isActive: row.isActive,
      due: due.toFixed(2),
    };
  }

  async suppliers(): Promise<SupplierDto[]> {
    const rows = await this.prisma.db.supplier.findMany({
      orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
    });
    const due = await this.dueOf(rows.map((row) => row.id));
    return rows.map((row) => this.toSupplier(row, due.get(row.id) ?? ZERO));
  }

  private async loadSupplier(id: string): Promise<Supplier> {
    const row = await this.prisma.db.supplier.findUnique({ where: { id } });
    if (!row) throw notFound('Supplier');
    return row;
  }

  async supplier(id: string): Promise<SupplierDto> {
    const row = await this.loadSupplier(id);
    return this.toSupplier(row, (await this.dueOf([id])).get(id) ?? ZERO);
  }

  async createSupplier(body: SupplierCreate): Promise<SupplierDto> {
    const row = await this.prisma.supplier.create({
      data: {
        name: body.name,
        phone: body.phone ?? null,
        notes: body.notes ?? null,
        isActive: body.isActive ?? true,
      },
    });
    this.audit.setEntityId(row.id);
    return this.toSupplier(row, ZERO);
  }

  async updateSupplier(id: string, body: SupplierUpdate): Promise<SupplierDto> {
    this.audit.setBefore(await this.supplier(id));
    await this.prisma.supplier.update({ where: { id }, data: body });
    return this.supplier(id);
  }

  /** A supplier still owed money (or owing it) stays until the ledger is settled. */
  async removeSupplier(id: string): Promise<void> {
    const before = await this.supplier(id);
    this.audit.setBefore(before);
    if (!new Prisma.Decimal(before.due).isZero()) {
      throw new AppError(
        ErrorCode.CONFLICT,
        `Settle the ${before.due} balance first`,
        HttpStatus.CONFLICT,
      );
    }
    await this.prisma.supplier.update({
      where: { id },
      data: { deletedAt: this.clock.now(), isActive: false },
    });
  }

  async addSupplierPayment(
    supplierId: string,
    body: SupplierPaymentCreate,
    staff: StaffPrincipal,
  ): Promise<SupplierPaymentDto> {
    await this.loadSupplier(supplierId);
    const day = body.date ?? this.today();
    assertEntryDay(day, this.today());
    const row = await this.prisma.supplierPayment.create({
      data: {
        supplierId,
        date: dateColumn(day),
        amount: new Prisma.Decimal(body.amount),
        method: body.method,
        note: body.note ?? null,
        createdById: staff.id,
      },
    });
    this.audit.setEntityId(row.id);
    return {
      id: row.id,
      supplierId,
      date: dayOf(row.date),
      amount: row.amount.toFixed(2),
      method: row.method,
      note: row.note,
      createdAt: row.createdAt.toISOString(),
    };
  }

  async removeSupplierPayment(supplierId: string, paymentId: string): Promise<void> {
    const row = await this.prisma.db.supplierPayment.findFirst({
      where: { id: paymentId, supplierId },
    });
    if (!row) throw notFound('Supplier payment');
    assertEntryDay(dayOf(row.date), this.today());
    this.audit.setBefore({
      amount: row.amount.toFixed(2),
      date: dayOf(row.date),
      method: row.method,
    });
    this.audit.setEntityId(paymentId);
    await this.prisma.supplierPayment.update({
      where: { id: paymentId },
      data: { deletedAt: this.clock.now() },
    });
  }

  /** The creditor ledger: what each purchase left owing and each payment settled, with the running due. */
  async ledger(supplierId: string): Promise<LedgerDto> {
    const supplier = await this.supplier(supplierId);
    const [purchases, payments] = await Promise.all([
      this.prisma.db.purchase.findMany({
        where: { supplierId },
        orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
      }),
      this.prisma.db.supplierPayment.findMany({
        where: { supplierId },
        orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
      }),
    ]);
    const events = [
      ...purchases.map((row) => ({
        date: row.date,
        at: row.createdAt,
        kind: 'purchase' as const,
        id: row.id,
        description: row.note ? `${row.category} · ${row.note}` : row.category,
        amount: row.total.minus(row.paidAmount),
      })),
      ...payments.map((row) => ({
        date: row.date,
        at: row.createdAt,
        kind: 'payment' as const,
        id: row.id,
        description: row.note ? `${row.method} · ${row.note}` : row.method,
        amount: row.amount,
      })),
    ].sort((a, b) => a.date.getTime() - b.date.getTime() || a.at.getTime() - b.at.getTime());
    let balance = ZERO;
    const entries = events.map((event) => {
      balance =
        event.kind === 'purchase' ? balance.plus(event.amount) : balance.minus(event.amount);
      return {
        date: dayOf(event.date),
        kind: event.kind,
        id: event.id,
        description: event.description,
        amount: event.amount.toFixed(2),
        balance: balance.toFixed(2),
      };
    });
    return { supplier, entries };
  }

  // ─── Purchases ───────────────────────────────────────────────────────────────────────────────

  async list(query: PurchaseListQuery): Promise<Paginated<PurchaseDto>> {
    const where: Prisma.PurchaseWhereInput = {
      category: query.category,
      supplierId: query.supplierId,
      ...((query.from ?? query.to) && {
        date: {
          ...(query.from && { gte: dateColumn(query.from) }),
          ...(query.to && { lte: dateColumn(query.to) }),
        },
      }),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.db.purchase.findMany({
        where,
        include: PURCHASE_INCLUDE,
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.db.purchase.count({ where }),
    ]);
    return new Paginated(
      rows.map((row) => this.toPurchase(row)),
      total,
      query.page,
      query.pageSize,
    );
  }

  private async loadPurchase(id: string): Promise<PurchaseRow> {
    const row = await this.prisma.db.purchase.findUnique({
      where: { id },
      include: PURCHASE_INCLUDE,
    });
    if (!row) throw notFound('Purchase');
    return row;
  }

  async get(id: string): Promise<PurchaseDto> {
    return this.toPurchase(await this.loadPurchase(id));
  }

  /** Validates references and amounts, then writes the lines and their PURCHASE movements. */
  private async writeLines(
    tx: Tx,
    purchaseId: string,
    day: string,
    body: PurchaseWrite,
  ): Promise<Decimal> {
    const itemIds = body.lines.flatMap((line) => (line.itemId ? [line.itemId] : []));
    const items = await tx.inventoryItem.findMany({
      where: { id: { in: itemIds }, deletedAt: null },
    });
    if (items.length !== new Set(itemIds).size) {
      throw new AppError(
        ErrorCode.UNPROCESSABLE,
        'An inventory item does not exist',
        HttpStatus.UNPROCESSABLE_ENTITY,
        [{ path: 'lines', message: 'unknown itemId' }],
      );
    }
    let total = ZERO;
    for (const line of body.lines) {
      const quantity = new Prisma.Decimal(line.quantity);
      const unitCost = new Prisma.Decimal(line.unitCost);
      const amount = lineTotal(quantity, unitCost);
      total = total.plus(amount);
      await tx.purchaseLine.create({
        data: {
          purchaseId,
          itemId: line.itemId ?? null,
          description: line.description ?? null,
          quantity,
          unitCost,
          lineTotal: amount,
          ...(line.itemId && {
            stockMovement: {
              create: {
                itemId: line.itemId,
                date: dateColumn(day),
                type: StockMovementType.PURCHASE,
                quantity,
                unitCost,
              },
            },
          }),
        },
      });
    }
    if (new Prisma.Decimal(body.paidAmount).gt(total)) {
      throw new AppError(
        ErrorCode.UNPROCESSABLE,
        'Paid more than the purchase total',
        HttpStatus.UNPROCESSABLE_ENTITY,
        [{ path: 'paidAmount', message: `at most ${total.toFixed(2)}` }],
      );
    }
    // What is not paid on the spot is owed to someone; without a supplier no ledger would carry it.
    if (!body.supplierId && new Prisma.Decimal(body.paidAmount).lt(total)) {
      throw new AppError(
        ErrorCode.UNPROCESSABLE,
        'Choose the supplier who is owed the rest',
        HttpStatus.UNPROCESSABLE_ENTITY,
        [{ path: 'supplierId', message: 'required when paidAmount is below the total' }],
      );
    }
    return total;
  }

  private async assertSupplier(supplierId: string | null | undefined): Promise<void> {
    if (supplierId) await this.loadSupplier(supplierId);
  }

  async create(body: PurchaseWrite, staff: StaffPrincipal): Promise<PurchaseDto> {
    const day = body.date ?? this.today();
    assertEntryDay(day, this.today());
    await this.assertSupplier(body.supplierId);
    const id = await this.prisma.$transaction(async (tx) => {
      const purchase = await tx.purchase.create({
        data: {
          date: dateColumn(day),
          supplierId: body.supplierId ?? null,
          category: body.category,
          total: ZERO,
          paidAmount: ZERO,
          note: body.note ?? null,
          createdById: staff.id,
        },
      });
      const total = await this.writeLines(tx, purchase.id, day, body);
      await tx.purchase.update({
        where: { id: purchase.id },
        data: { total, paidAmount: new Prisma.Decimal(body.paidAmount) },
      });
      return purchase.id;
    });
    this.audit.setEntityId(id);
    await this.inventory.refreshSnapshotsFrom(day);
    return this.get(id);
  }

  /** D2: a purchase can be corrected while its day is inside the correction window; older books are closed. */
  private assertEditable(row: PurchaseRow): void {
    assertEntryDay(dayOf(row.date), this.today());
  }

  private async clearLines(tx: Tx, purchaseId: string): Promise<void> {
    const lines = await tx.purchaseLine.findMany({ where: { purchaseId }, select: { id: true } });
    await tx.stockMovement.deleteMany({
      where: { purchaseLineId: { in: lines.map((line) => line.id) } },
    });
    await tx.purchaseLine.deleteMany({ where: { purchaseId } });
  }

  async update(id: string, body: PurchaseWrite): Promise<PurchaseDto> {
    const before = await this.loadPurchase(id);
    this.audit.setBefore(this.toPurchase(before));
    this.assertEditable(before);
    if (body.date && body.date !== dayOf(before.date)) {
      throw new AppError(
        ErrorCode.UNPROCESSABLE,
        'The date of a purchase cannot change',
        HttpStatus.UNPROCESSABLE_ENTITY,
        [{ path: 'date', message: 'leave it out or send the same day' }],
      );
    }
    await this.assertSupplier(body.supplierId);
    await this.prisma.$transaction(async (tx) => {
      await this.clearLines(tx, id);
      const total = await this.writeLines(tx, id, dayOf(before.date), body);
      await tx.purchase.update({
        where: { id },
        data: {
          supplierId: body.supplierId ?? null,
          category: body.category,
          total,
          paidAmount: new Prisma.Decimal(body.paidAmount),
          note: body.note ?? null,
        },
      });
    });
    await this.inventory.refreshSnapshotsFrom(dayOf(before.date));
    return this.get(id);
  }

  async remove(id: string): Promise<void> {
    const before = await this.loadPurchase(id);
    this.audit.setBefore(this.toPurchase(before));
    this.assertEditable(before);
    await this.prisma.$transaction(async (tx) => {
      const lines = before.lines.map((line) => line.id);
      await tx.stockMovement.deleteMany({ where: { purchaseLineId: { in: lines } } });
      await tx.purchase.update({ where: { id }, data: { deletedAt: this.clock.now() } });
    });
    await this.inventory.refreshSnapshotsFrom(dayOf(before.date));
  }
}
