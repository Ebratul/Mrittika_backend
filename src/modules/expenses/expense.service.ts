import { HttpStatus, Injectable } from '@nestjs/common';

import type { StaffPrincipal } from '../../common/auth/principal.js';
import { Paginated } from '../../common/dto/paginated.js';
import { AppError } from '../../common/errors/app-error.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import { Clock } from '../../common/time/clock.js';
import { dateColumn, dayOf, dhakaDate } from '../../common/time/dhaka.js';
import { assertEntryDay } from '../../common/time/entry-day.js';
import {
  type ExpenseCategory,
  type ExpenseCategoryCode,
  Prisma,
  RecurrenceFrequency,
  type RecurringExpense,
} from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditContext } from '../audit/audit-context.js';
import type {
  CategoryDto,
  ExpenseCreate,
  ExpenseDto,
  ExpenseListQuery,
  ExpenseUpdate,
  PayoutCreate,
  PayoutDto,
  PayoutListQuery,
  PayoutUpdate,
  PostResult,
  RecurringCreate,
  RecurringDto,
  RecurringUpdate,
} from './expense.interface.js';

function notFound(what: string): AppError {
  return new AppError(ErrorCode.NOT_FOUND, `${what} not found`, HttpStatus.NOT_FOUND);
}

function toCategory(row: ExpenseCategory): CategoryDto {
  return { id: row.id, code: row.code, nameBn: row.nameBn, nameEn: row.nameEn };
}

function dayRange(from?: string, to?: string): Prisma.DateTimeFilter | undefined {
  if (!from && !to) return undefined;
  return { ...(from && { gte: dateColumn(from) }), ...(to && { lte: dateColumn(to) }) };
}

/**
 * Whether a recurring expense falls on a day: daily ones every day in their range, monthly ones on the
 * start date's day of the month (the last day in shorter months).
 */
export function isDue(
  recurring: Pick<RecurringExpense, 'frequency' | 'startDate' | 'endDate'>,
  day: string,
): boolean {
  const start = dayOf(recurring.startDate);
  if (day < start || (recurring.endDate && day > dayOf(recurring.endDate))) return false;
  if (recurring.frequency === RecurrenceFrequency.DAILY) return true;
  const [year, month, date] = day.split('-').map(Number) as [number, number, number];
  const lastOfMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return date === Math.min(Number(start.slice(8, 10)), lastOfMonth);
}

const EXPENSE_INCLUDE = { category: true } as const;
type ExpenseRow = Prisma.ExpenseGetPayload<{ include: typeof EXPENSE_INCLUDE }>;
type RecurringRow = Prisma.RecurringExpenseGetPayload<{ include: typeof EXPENSE_INCLUDE }>;
const PAYOUT_INCLUDE = { rider: { select: { id: true, name: true } } } as const;
type PayoutRow = Prisma.RiderPayoutGetPayload<{ include: typeof PAYOUT_INCLUDE }>;

function toExpense(row: ExpenseRow): ExpenseDto {
  return {
    id: row.id,
    date: dayOf(row.date),
    category: toCategory(row.category),
    amount: row.amount.toFixed(2),
    method: row.method,
    note: row.note,
    recurringExpenseId: row.recurringExpenseId,
    createdAt: row.createdAt.toISOString(),
  };
}

function toRecurring(row: RecurringRow): RecurringDto {
  return {
    id: row.id,
    category: toCategory(row.category),
    amount: row.amount.toFixed(2),
    frequency: row.frequency,
    startDate: dayOf(row.startDate),
    endDate: row.endDate ? dayOf(row.endDate) : null,
    isActive: row.isActive,
    note: row.note,
  };
}

function toPayout(row: PayoutRow): PayoutDto {
  return {
    id: row.id,
    rider: row.rider,
    date: dayOf(row.date),
    amount: row.amount.toFixed(2),
    orderId: row.orderId,
    note: row.note,
    createdAt: row.createdAt.toISOString(),
  };
}

@Injectable()
export class ExpensesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditContext,
    private readonly clock: Clock,
  ) {}

  private today(): string {
    return dhakaDate(this.clock.now());
  }

  async categories(): Promise<CategoryDto[]> {
    return (await this.prisma.expenseCategory.findMany({ orderBy: { sortOrder: 'asc' } })).map(
      toCategory,
    );
  }

  private async categoryId(code: ExpenseCategoryCode): Promise<string> {
    const row = await this.prisma.expenseCategory.findUnique({ where: { code } });
    if (!row) throw notFound('Expense category');
    return row.id;
  }

  // ─── Expenses ────────────────────────────────────────────────────────────────────────────────

  async list(query: ExpenseListQuery): Promise<Paginated<ExpenseDto>> {
    const where: Prisma.ExpenseWhereInput = {
      date: dayRange(query.from, query.to),
      ...(query.category && { category: { code: query.category } }),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.db.expense.findMany({
        where,
        include: EXPENSE_INCLUDE,
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.db.expense.count({ where }),
    ]);
    return new Paginated(rows.map(toExpense), total, query.page, query.pageSize);
  }

  private async load(id: string): Promise<ExpenseRow> {
    const row = await this.prisma.db.expense.findUnique({
      where: { id },
      include: EXPENSE_INCLUDE,
    });
    if (!row) throw notFound('Expense');
    return row;
  }

  async get(id: string): Promise<ExpenseDto> {
    return toExpense(await this.load(id));
  }

  async create(body: ExpenseCreate, staff: StaffPrincipal): Promise<ExpenseDto> {
    const day = body.date ?? this.today();
    assertEntryDay(day, this.today());
    const row = await this.prisma.expense.create({
      data: {
        date: dateColumn(day),
        categoryId: await this.categoryId(body.category),
        amount: new Prisma.Decimal(body.amount),
        method: body.method ?? null,
        note: body.note ?? null,
        createdById: staff.id,
      },
      include: EXPENSE_INCLUDE,
    });
    this.audit.setEntityId(row.id);
    return toExpense(row);
  }

  /** Also how a day's recurring posting is changed (e.g. Marketing 2,000 instead of 3,000 that day). */
  async update(id: string, body: ExpenseUpdate): Promise<ExpenseDto> {
    const before = await this.load(id);
    this.audit.setBefore(toExpense(before));
    assertEntryDay(dayOf(before.date), this.today());
    if (body.date) {
      // A posting is tied to its day: moving it would free that day for the job to post again.
      if (before.recurringExpenseId && body.date !== dayOf(before.date)) {
        throw new AppError(
          ErrorCode.UNPROCESSABLE,
          'A recurring posting stays on its day; delete it to skip the day and add a new expense instead',
          HttpStatus.UNPROCESSABLE_ENTITY,
          [{ path: 'date', message: 'cannot change for a recurring posting' }],
        );
      }
      assertEntryDay(body.date, this.today());
    }
    const row = await this.prisma.expense.update({
      where: { id },
      data: {
        date: body.date ? dateColumn(body.date) : undefined,
        categoryId: body.category ? await this.categoryId(body.category) : undefined,
        amount: body.amount === undefined ? undefined : new Prisma.Decimal(body.amount),
        method: body.method,
        note: body.note,
      },
      include: EXPENSE_INCLUDE,
    });
    return toExpense(row);
  }

  /** Removing a recurring posting skips that day for good: the job never posts a day twice (unique key). */
  async remove(id: string): Promise<void> {
    const before = await this.load(id);
    this.audit.setBefore(toExpense(before));
    assertEntryDay(dayOf(before.date), this.today());
    await this.prisma.expense.update({ where: { id }, data: { deletedAt: this.clock.now() } });
  }

  // ─── Recurring expenses ──────────────────────────────────────────────────────────────────────

  async recurring(): Promise<RecurringDto[]> {
    const rows = await this.prisma.db.recurringExpense.findMany({
      include: EXPENSE_INCLUDE,
      orderBy: [{ isActive: 'desc' }, { createdAt: 'asc' }],
    });
    return rows.map(toRecurring);
  }

  private async loadRecurring(id: string): Promise<RecurringRow> {
    const row = await this.prisma.db.recurringExpense.findUnique({
      where: { id },
      include: EXPENSE_INCLUDE,
    });
    if (!row) throw notFound('Recurring expense');
    return row;
  }

  async createRecurring(body: RecurringCreate): Promise<RecurringDto> {
    const row = await this.prisma.recurringExpense.create({
      data: {
        categoryId: await this.categoryId(body.category),
        amount: new Prisma.Decimal(body.amount),
        frequency: body.frequency,
        startDate: dateColumn(body.startDate),
        endDate: body.endDate ? dateColumn(body.endDate) : null,
        isActive: body.isActive ?? true,
        note: body.note ?? null,
      },
      include: EXPENSE_INCLUDE,
    });
    this.audit.setEntityId(row.id);
    return toRecurring(row);
  }

  /** Changes apply to days posted from now on; past postings keep their amounts. */
  async updateRecurring(id: string, body: RecurringUpdate): Promise<RecurringDto> {
    const before = await this.loadRecurring(id);
    this.audit.setBefore(toRecurring(before));
    const start = body.startDate ?? dayOf(before.startDate);
    const end = body.endDate === undefined ? before.endDate && dayOf(before.endDate) : body.endDate;
    if (end && end < start) {
      throw new AppError(
        ErrorCode.VALIDATION_FAILED,
        'endDate comes after startDate',
        HttpStatus.BAD_REQUEST,
        [{ path: 'endDate', message: 'on or after startDate' }],
      );
    }
    const row = await this.prisma.recurringExpense.update({
      where: { id },
      data: {
        categoryId: body.category ? await this.categoryId(body.category) : undefined,
        amount: body.amount === undefined ? undefined : new Prisma.Decimal(body.amount),
        frequency: body.frequency,
        startDate: dateColumn(start),
        endDate: end ? dateColumn(end) : null,
        isActive: body.isActive,
        note: body.note,
      },
      include: EXPENSE_INCLUDE,
    });
    return toRecurring(row);
  }

  async removeRecurring(id: string): Promise<void> {
    this.audit.setBefore(toRecurring(await this.loadRecurring(id)));
    await this.prisma.recurringExpense.update({
      where: { id },
      data: { deletedAt: this.clock.now(), isActive: false },
    });
  }

  /**
   * Posts the day's recurring expenses (business-rules §4.4). Safe to run any number of times: a day already
   * posted, or skipped by deleting its posting, is left alone because of the (recurring, day) unique key.
   */
  async post(day?: string): Promise<PostResult> {
    const date = day ?? this.today();
    assertEntryDay(date, this.today());
    const candidates = await this.prisma.db.recurringExpense.findMany({
      where: { isActive: true },
    });
    const due = candidates.filter((recurring) => isDue(recurring, date));
    const { count } = await this.prisma.expense.createMany({
      data: due.map((recurring) => ({
        date: dateColumn(date),
        categoryId: recurring.categoryId,
        amount: recurring.amount,
        recurringExpenseId: recurring.id,
        note: recurring.note,
      })),
      skipDuplicates: true,
    });
    this.audit.setEntityId(date);
    this.audit.setAfter({ date, posted: count });
    return { date, posted: count };
  }

  // ─── Rider payouts ───────────────────────────────────────────────────────────────────────────

  async payouts(query: PayoutListQuery): Promise<Paginated<PayoutDto>> {
    const where: Prisma.RiderPayoutWhereInput = {
      riderId: query.riderId,
      date: dayRange(query.from, query.to),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.db.riderPayout.findMany({
        where,
        include: PAYOUT_INCLUDE,
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.db.riderPayout.count({ where }),
    ]);
    return new Paginated(rows.map(toPayout), total, query.page, query.pageSize);
  }

  private async loadPayout(id: string): Promise<PayoutRow> {
    const row = await this.prisma.db.riderPayout.findUnique({
      where: { id },
      include: PAYOUT_INCLUDE,
    });
    if (!row) throw notFound('Rider payout');
    return row;
  }

  /** The rider exists, and a linked order is one that rider delivered. */
  private async assertRefs(riderId: string, orderId: string | null | undefined): Promise<void> {
    if (!(await this.prisma.db.rider.findUnique({ where: { id: riderId } })))
      throw notFound('Rider');
    if (orderId && !(await this.prisma.order.findFirst({ where: { id: orderId, riderId } })))
      throw notFound('Order of this rider');
  }

  async createPayout(body: PayoutCreate, staff: StaffPrincipal): Promise<PayoutDto> {
    const day = body.date ?? this.today();
    assertEntryDay(day, this.today());
    await this.assertRefs(body.riderId, body.orderId);
    const row = await this.prisma.riderPayout.create({
      data: {
        riderId: body.riderId,
        date: dateColumn(day),
        amount: new Prisma.Decimal(body.amount),
        orderId: body.orderId ?? null,
        note: body.note ?? null,
        createdById: staff.id,
      },
      include: PAYOUT_INCLUDE,
    });
    this.audit.setEntityId(row.id);
    return toPayout(row);
  }

  async updatePayout(id: string, body: PayoutUpdate): Promise<PayoutDto> {
    const before = await this.loadPayout(id);
    this.audit.setBefore(toPayout(before));
    assertEntryDay(dayOf(before.date), this.today());
    if (body.date) assertEntryDay(body.date, this.today());
    await this.assertRefs(
      body.riderId ?? before.riderId,
      body.orderId === undefined ? before.orderId : body.orderId,
    );
    const row = await this.prisma.riderPayout.update({
      where: { id },
      data: {
        riderId: body.riderId,
        date: body.date ? dateColumn(body.date) : undefined,
        amount: body.amount === undefined ? undefined : new Prisma.Decimal(body.amount),
        orderId: body.orderId,
        note: body.note,
      },
      include: PAYOUT_INCLUDE,
    });
    return toPayout(row);
  }

  async removePayout(id: string): Promise<void> {
    const before = await this.loadPayout(id);
    this.audit.setBefore(toPayout(before));
    assertEntryDay(dayOf(before.date), this.today());
    await this.prisma.riderPayout.update({ where: { id }, data: { deletedAt: this.clock.now() } });
  }
}
