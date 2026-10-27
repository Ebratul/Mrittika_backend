import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { z } from 'zod';

import { CurrentUser, Permissions } from '../../common/auth/decorators.js';
import { Permission } from '../../common/auth/permissions.js';
import type { StaffPrincipal } from '../../common/auth/principal.js';
import { ApiPaginated } from '../../common/decorators/api-paginated.decorator.js';
import { idParamSchema } from '../../common/dto/fields.js';
import type { Paginated } from '../../common/dto/paginated.js';
import { AuditAction, AuditEntity } from '../audit/audit-actions.js';
import { Audited } from '../audit/audited.decorator.js';
import { ApiErrors } from '../auth/api-docs.js';
import {
  type CategoryDto,
  categorySchema,
  type ExpenseCreate,
  expenseCreateSchema,
  type ExpenseDto,
  type ExpenseListQuery,
  expenseListQuerySchema,
  expenseSchema,
  type ExpenseUpdate,
  expenseUpdateSchema,
  type PayoutCreate,
  payoutCreateSchema,
  type PayoutDto,
  type PayoutListQuery,
  payoutListQuerySchema,
  payoutSchema,
  type PayoutUpdate,
  payoutUpdateSchema,
  postQuerySchema,
  type PostResult,
  postResultSchema,
  type RecurringCreate,
  recurringCreateSchema,
  type RecurringDto,
  recurringSchema,
  type RecurringUpdate,
  recurringUpdateSchema,
} from './expenses.schemas.js';
import { ExpensesService } from './expenses.service.js';

const NOT_FOUND: [number, string] = [404, 'NOT_FOUND'];

@ApiTags('admin: expenses')
@ApiBearerAuth('staff')
@Permissions(Permission.ExpensesWrite)
@ApiErrors([401, 'UNAUTHORIZED'], [403, 'FORBIDDEN (needs expenses:write)'])
@Controller('admin/expenses/recurring')
export class RecurringExpensesController {
  constructor(private readonly expenses: ExpensesService) {}

  @Get()
  @ApiOperation({ summary: 'Recurring expenses (Marketing ৳3,000/day, Daily Cost ৳5,050/day, …)' })
  @ApiOkResponse({ description: 'Recurring expenses', standardSchema: z.array(recurringSchema) })
  list(): Promise<RecurringDto[]> {
    return this.expenses.recurring();
  }

  @Post()
  @Audited(AuditAction.RecurringExpenseCreate, AuditEntity.RecurringExpense)
  @ApiOperation({ summary: 'Add a recurring expense' })
  @ApiCreatedResponse({ description: 'Created', standardSchema: recurringSchema })
  create(@Body({ schema: recurringCreateSchema }) body: RecurringCreate): Promise<RecurringDto> {
    return this.expenses.createRecurring(body);
  }

  @Post('post')
  @HttpCode(HttpStatus.OK)
  @Audited(AuditAction.RecurringExpensePost, AuditEntity.Expense)
  @ApiOperation({
    summary: "Post a day's recurring expenses now",
    description:
      'The daily job does this at 00:10 Dhaka time; running it again never posts a day twice or revives a skipped day.',
  })
  @ApiOkResponse({ description: 'Posted', standardSchema: postResultSchema })
  post(
    @Query({ schema: postQuerySchema }) query: z.infer<typeof postQuerySchema>,
  ): Promise<PostResult> {
    return this.expenses.post(query.date);
  }

  @Patch(':id')
  @Audited(AuditAction.RecurringExpenseUpdate, AuditEntity.RecurringExpense)
  @ApiOperation({ summary: 'Change a recurring expense (applies to days not yet posted)' })
  @ApiOkResponse({ description: 'Updated', standardSchema: recurringSchema })
  @ApiErrors(NOT_FOUND)
  update(
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: recurringUpdateSchema }) body: RecurringUpdate,
  ): Promise<RecurringDto> {
    return this.expenses.updateRecurring(id, body);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Audited(AuditAction.RecurringExpenseDelete, AuditEntity.RecurringExpense)
  @ApiOperation({ summary: 'Stop a recurring expense (past postings stay)' })
  @ApiNoContentResponse({ description: 'Stopped' })
  @ApiErrors(NOT_FOUND)
  remove(@Param('id', { schema: idParamSchema }) id: string): Promise<void> {
    return this.expenses.removeRecurring(id);
  }
}

@ApiTags('admin: expenses')
@ApiBearerAuth('staff')
@Permissions(Permission.ExpensesWrite)
@ApiErrors([401, 'UNAUTHORIZED'], [403, 'FORBIDDEN (needs expenses:write)'])
@Controller('admin/expenses')
export class ExpensesController {
  constructor(private readonly expenses: ExpensesService) {}

  @Get('categories')
  @ApiOperation({ summary: 'Expense categories in Daily Accounts column order' })
  @ApiOkResponse({ description: 'Categories', standardSchema: z.array(categorySchema) })
  categories(): Promise<CategoryDto[]> {
    return this.expenses.categories();
  }

  @Get()
  @ApiOperation({ summary: 'Expenses by date and category' })
  @ApiPaginated(expenseSchema)
  list(
    @Query({ schema: expenseListQuerySchema }) query: ExpenseListQuery,
  ): Promise<Paginated<ExpenseDto>> {
    return this.expenses.list(query);
  }

  @Post()
  @Audited(AuditAction.ExpenseCreate, AuditEntity.Expense)
  @ApiOperation({ summary: 'Record an expense (gas, transport, snacks, utilities, …)' })
  @ApiCreatedResponse({ description: 'Recorded', standardSchema: expenseSchema })
  create(
    @Body({ schema: expenseCreateSchema }) body: ExpenseCreate,
    @CurrentUser() staff: StaffPrincipal,
  ): Promise<ExpenseDto> {
    return this.expenses.create(body, staff);
  }

  @Get(':id')
  @ApiOperation({ summary: 'One expense' })
  @ApiOkResponse({ description: 'Expense', standardSchema: expenseSchema })
  @ApiErrors(NOT_FOUND)
  get(@Param('id', { schema: idParamSchema }) id: string): Promise<ExpenseDto> {
    return this.expenses.get(id);
  }

  @Patch(':id')
  @Audited(AuditAction.ExpenseUpdate, AuditEntity.Expense)
  @ApiOperation({ summary: 'Change an expense, including one day of a recurring expense' })
  @ApiOkResponse({ description: 'Updated', standardSchema: expenseSchema })
  @ApiErrors(NOT_FOUND)
  update(
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: expenseUpdateSchema }) body: ExpenseUpdate,
  ): Promise<ExpenseDto> {
    return this.expenses.update(id, body);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Audited(AuditAction.ExpenseDelete, AuditEntity.Expense)
  @ApiOperation({ summary: 'Remove an expense; for a recurring posting this skips that day' })
  @ApiNoContentResponse({ description: 'Removed' })
  @ApiErrors(NOT_FOUND)
  remove(@Param('id', { schema: idParamSchema }) id: string): Promise<void> {
    return this.expenses.remove(id);
  }
}

@ApiTags('admin: expenses')
@ApiBearerAuth('staff')
@Permissions(Permission.ExpensesWrite)
@ApiErrors([401, 'UNAUTHORIZED'], [403, 'FORBIDDEN (needs expenses:write)'])
@Controller('admin/rider-payouts')
export class RiderPayoutsController {
  constructor(private readonly expenses: ExpensesService) {}

  @Get()
  @ApiOperation({ summary: 'Rider payouts (the cash book Raidar column)' })
  @ApiPaginated(payoutSchema)
  list(
    @Query({ schema: payoutListQuerySchema }) query: PayoutListQuery,
  ): Promise<Paginated<PayoutDto>> {
    return this.expenses.payouts(query);
  }

  @Post()
  @Audited(AuditAction.RiderPayoutCreate, AuditEntity.RiderPayout)
  @ApiOperation({ summary: 'Pay a rider' })
  @ApiCreatedResponse({ description: 'Recorded', standardSchema: payoutSchema })
  @ApiErrors(NOT_FOUND)
  create(
    @Body({ schema: payoutCreateSchema }) body: PayoutCreate,
    @CurrentUser() staff: StaffPrincipal,
  ): Promise<PayoutDto> {
    return this.expenses.createPayout(body, staff);
  }

  @Patch(':id')
  @Audited(AuditAction.RiderPayoutUpdate, AuditEntity.RiderPayout)
  @ApiOperation({ summary: 'Change a rider payout' })
  @ApiOkResponse({ description: 'Updated', standardSchema: payoutSchema })
  @ApiErrors(NOT_FOUND)
  update(
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: payoutUpdateSchema }) body: PayoutUpdate,
  ): Promise<PayoutDto> {
    return this.expenses.updatePayout(id, body);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Audited(AuditAction.RiderPayoutDelete, AuditEntity.RiderPayout)
  @ApiOperation({ summary: 'Remove a rider payout' })
  @ApiNoContentResponse({ description: 'Removed' })
  @ApiErrors(NOT_FOUND)
  remove(@Param('id', { schema: idParamSchema }) id: string): Promise<void> {
    return this.expenses.removePayout(id);
  }
}
