import { HttpStatus, Injectable } from '@nestjs/common';

import { Permission, roleHas } from '../../common/auth/permissions.js';
import type { StaffPrincipal } from '../../common/auth/principal.js';
import { AppError } from '../../common/errors/app-error.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import { slugify, uniqueSlug } from '../../common/slug/slug.js';
import { Clock } from '../../common/time/clock.js';
import { dateColumn, dayOf, dhakaDate } from '../../common/time/dhaka.js';
import { assertEntryDay } from '../../common/time/entry-day.js';
import {
  type InventoryItem,
  Prisma,
  type PurchaseCategory,
  StockMovementType,
} from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditContext } from '../audit/audit-context.js';
import type {
  ItemCreate,
  ItemDto,
  ItemUpdate,
  MovementCreate,
  MovementDto,
  StatementDto,
  StatementRow,
} from './inventory.interface.js';
import { signedQuantity, stockRow, stockValue } from './stock-math.js';

const ZERO = new Prisma.Decimal(0);
const KITCHEN_TYPES: readonly StockMovementType[] = [
  StockMovementType.CONSUMPTION,
  StockMovementType.WASTE,
];

function toItem(row: InventoryItem): ItemDto {
  return {
    id: row.id,
    slug: row.slug,
    nameBn: row.nameBn,
    nameEn: row.nameEn,
    unit: row.unit,
    unitCost: row.unitCost.toFixed(2),
    reorderLevel: row.reorderLevel?.toFixed(3) ?? null,
    category: row.category,
    isActive: row.isActive,
  };
}

const MOVEMENT_INCLUDE = {
  item: { select: { nameBn: true } },
  purchaseLine: { select: { purchaseId: true } },
  createdBy: { select: { id: true, name: true } },
} as const;
type MovementRow = Prisma.StockMovementGetPayload<{ include: typeof MOVEMENT_INCLUDE }>;

function toMovement(row: MovementRow): MovementDto {
  return {
    id: row.id,
    itemId: row.itemId,
    itemNameBn: row.item.nameBn,
    date: dayOf(row.date),
    type: row.type,
    quantity: row.quantity.toFixed(3),
    unitCost: row.unitCost.toFixed(2),
    note: row.note,
    purchaseId: row.purchaseLine?.purchaseId ?? null,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
  };
}

function notFound(): AppError {
  return new AppError(ErrorCode.NOT_FOUND, 'Inventory item not found', HttpStatus.NOT_FOUND);
}

@Injectable()
export class InventoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditContext,
    private readonly clock: Clock,
  ) {}

  today(): string {
    return dhakaDate(this.clock.now());
  }

  async items(category?: PurchaseCategory, includeInactive = false): Promise<ItemDto[]> {
    const rows = await this.prisma.db.inventoryItem.findMany({
      where: { category, ...(!includeInactive && { isActive: true }) },
      orderBy: [{ category: 'asc' }, { nameBn: 'asc' }],
    });
    return rows.map(toItem);
  }

  private async load(id: string): Promise<InventoryItem> {
    const row = await this.prisma.db.inventoryItem.findUnique({ where: { id } });
    if (!row) throw notFound();
    return row;
  }

  async item(id: string): Promise<ItemDto> {
    return toItem(await this.load(id));
  }

  async create(body: ItemCreate): Promise<ItemDto> {
    // Removed items keep their slug (unique index), so the bare client checks them too.
    const slug =
      body.slug ??
      (await uniqueSlug(
        slugify(body.nameEn),
        async (candidate) =>
          (await this.prisma.inventoryItem.count({ where: { slug: candidate } })) > 0,
      ));
    const row = await this.prisma.inventoryItem.create({
      data: {
        slug,
        nameBn: body.nameBn,
        nameEn: body.nameEn,
        unit: body.unit,
        unitCost: new Prisma.Decimal(body.unitCost),
        reorderLevel: body.reorderLevel ? new Prisma.Decimal(body.reorderLevel) : null,
        category: body.category,
        isActive: body.isActive ?? true,
      },
    });
    this.audit.setEntityId(row.id);
    return toItem(row);
  }

  /** A new unit cost values today and later days; days already snapshotted keep the cost of their night. */
  async update(id: string, body: ItemUpdate): Promise<ItemDto> {
    this.audit.setBefore(toItem(await this.load(id)));
    const row = await this.prisma.inventoryItem.update({
      where: { id },
      data: {
        nameBn: body.nameBn,
        nameEn: body.nameEn,
        unit: body.unit,
        unitCost: body.unitCost === undefined ? undefined : new Prisma.Decimal(body.unitCost),
        reorderLevel:
          body.reorderLevel === undefined
            ? undefined
            : body.reorderLevel && new Prisma.Decimal(body.reorderLevel),
        category: body.category,
        isActive: body.isActive,
      },
    });
    return toItem(row);
  }

  /**
   * The item leaves the lists; its movements stay, so past statements still show it. Stock on hand would
   * vanish from the books, so it must be used up or adjusted to zero first.
   */
  async remove(id: string): Promise<void> {
    const item = await this.load(id);
    this.audit.setBefore(toItem(item));
    const onHand = await this.prisma.stockMovement.aggregate({
      where: { itemId: id },
      _sum: { quantity: true },
    });
    if (!(onHand._sum.quantity ?? ZERO).isZero()) {
      throw new AppError(
        ErrorCode.CONFLICT,
        `${onHand._sum.quantity?.toFixed(3) ?? ''} ${item.unit} still in stock; adjust it to zero first`,
        HttpStatus.CONFLICT,
      );
    }
    await this.prisma.inventoryItem.update({
      where: { id },
      data: { deletedAt: this.clock.now(), isActive: false },
    });
  }

  async movements(day?: string, itemId?: string): Promise<MovementDto[]> {
    const rows = await this.prisma.stockMovement.findMany({
      where: { date: dateColumn(day ?? this.today()), itemId },
      include: MOVEMENT_INCLUDE,
      orderBy: [{ createdAt: 'asc' }],
    });
    return rows.map(toMovement);
  }

  /**
   * Manual entries. The kitchen (stock:consume without inventory:write) records consumption and waste for
   * today only (D1); corrections of past days are adjustments with a reason.
   */
  async addMovement(body: MovementCreate, staff: StaffPrincipal): Promise<MovementDto> {
    const day = body.date ?? this.today();
    if (!roleHas(staff.role, [Permission.InventoryWrite])) {
      if (!KITCHEN_TYPES.includes(body.type) || day !== this.today()) {
        throw new AppError(
          ErrorCode.FORBIDDEN,
          "The kitchen records today's consumption and waste only",
          HttpStatus.FORBIDDEN,
        );
      }
    }
    assertEntryDay(day, this.today());
    const item = await this.load(body.itemId);
    const row = await this.prisma.stockMovement.create({
      data: {
        itemId: item.id,
        date: dateColumn(day),
        type: body.type,
        quantity: signedQuantity(body.type, new Prisma.Decimal(body.quantity)),
        unitCost: item.unitCost,
        note: body.note ?? null,
        createdById: staff.id,
      },
      include: MOVEMENT_INCLUDE,
    });
    this.audit.setEntityId(row.id);
    await this.refreshSnapshotsFrom(day);
    return toMovement(row);
  }

  /** The stock sheet for one day, computed from movements (business-rules §4.3). */
  async statement(day?: string): Promise<StatementDto> {
    const date = day ?? this.today();
    const column = dateColumn(date);
    const [items, before, onDay, snapshots] = await Promise.all([
      // Removed items too: their past days still count (they leave the sheet once nothing is left).
      this.prisma.inventoryItem.findMany({ orderBy: [{ category: 'asc' }, { nameBn: 'asc' }] }),
      this.prisma.stockMovement.groupBy({
        by: ['itemId'],
        where: { date: { lt: column } },
        _sum: { quantity: true },
      }),
      this.prisma.stockMovement.groupBy({
        by: ['itemId', 'type'],
        where: { date: column },
        _sum: { quantity: true },
      }),
      this.prisma.stockDaySnapshot.findMany({
        where: { date: column },
        select: { itemId: true, unitCost: true },
      }),
    ]);
    // A past day is valued at the cost frozen in its night's snapshot; today and unsnapshotted days use the
    // current cost (business-rules §4.3, "MRP").
    const costOf = new Map(snapshots.map((snapshot) => [snapshot.itemId, snapshot.unitCost]));
    const openingOf = new Map(before.map((group) => [group.itemId, group._sum.quantity ?? ZERO]));
    const rows: StatementRow[] = [];
    for (const item of items) {
      const movements = onDay
        .filter((group) => group.itemId === item.id)
        .map((group) => ({ type: group.type, quantity: group._sum.quantity ?? ZERO }));
      const opening = openingOf.get(item.id) ?? ZERO;
      // Inactive and removed items appear only while they still have stock or moved that day.
      if ((!item.isActive || item.deletedAt) && opening.isZero() && movements.length === 0)
        continue;
      const row = stockRow(opening, movements);
      const unitCost = costOf.get(item.id) ?? item.unitCost;
      rows.push({
        itemId: item.id,
        nameBn: item.nameBn,
        nameEn: item.nameEn,
        unit: item.unit,
        category: item.category,
        unitCost: unitCost.toFixed(2),
        opening: row.opening.toFixed(3),
        purchase: row.purchase.toFixed(3),
        total: row.total.toFixed(3),
        consumption: row.consumption.toFixed(3),
        waste: row.waste.toFixed(3),
        adjustment: row.adjustment.toFixed(3),
        closing: row.closing.toFixed(3),
        openingValue: stockValue(row.opening, unitCost).toFixed(2),
        purchaseValue: stockValue(row.purchase, unitCost).toFixed(2),
        consumptionValue: stockValue(row.consumption, unitCost).toFixed(2),
        closingValue: stockValue(row.closing, unitCost).toFixed(2),
        reorderLevel: item.reorderLevel?.toFixed(3) ?? null,
        lowStock: item.reorderLevel !== null && row.closing.lt(item.reorderLevel),
      });
    }
    const sum = (key: 'openingValue' | 'purchaseValue' | 'consumptionValue' | 'closingValue') =>
      rows.reduce((total, row) => total.plus(row[key]), ZERO).toFixed(2);
    return {
      date,
      rows,
      totals: {
        openingValue: sum('openingValue'),
        purchaseValue: sum('purchaseValue'),
        consumptionValue: sum('consumptionValue'),
        closingValue: sum('closingValue'),
      },
    };
  }

  async lowStock(): Promise<StatementRow[]> {
    return (await this.statement()).rows.filter((row) => row.lowStock);
  }

  /** Writes the day's statement into StockDaySnapshot (nightly job and backfill); rerunning a day replaces it. */
  async snapshot(day: string): Promise<number> {
    const { rows } = await this.statement(day);
    const date = dateColumn(day);
    await this.prisma.$transaction(
      rows.map((row) => {
        const data = {
          openingQty: new Prisma.Decimal(row.opening),
          purchaseQty: new Prisma.Decimal(row.purchase),
          consumptionQty: new Prisma.Decimal(row.consumption),
          wasteQty: new Prisma.Decimal(row.waste),
          adjustmentQty: new Prisma.Decimal(row.adjustment),
          closingQty: new Prisma.Decimal(row.closing),
        };
        // A rerun keeps the cost the night froze, so a later price change never revalues a past day.
        return this.prisma.stockDaySnapshot.upsert({
          where: { itemId_date: { itemId: row.itemId, date } },
          create: { itemId: row.itemId, date, ...data, unitCost: new Prisma.Decimal(row.unitCost) },
          update: data,
        });
      }),
    );
    return rows.length;
  }

  /**
   * A dated-back movement or purchase changes every later day's quantities; the days already snapshotted are
   * written again so stored snapshots never disagree with the statement.
   */
  async refreshSnapshotsFrom(day: string): Promise<void> {
    if (day >= this.today()) return;
    const days = await this.prisma.stockDaySnapshot.findMany({
      where: { date: { gte: dateColumn(day) } },
      distinct: ['date'],
      select: { date: true },
      orderBy: { date: 'asc' },
    });
    for (const { date } of days) await this.snapshot(dayOf(date));
  }
}
