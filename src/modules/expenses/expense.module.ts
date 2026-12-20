import { Module } from '@nestjs/common';

import {
  ExpensesController,
  RecurringExpensesController,
  RiderPayoutsController,
} from './expense.controller.js';
import { ExpensesService } from './expense.service.js';

// RecurringExpensesController first: its /admin/expenses/recurring routes must match before /:id.
@Module({
  controllers: [RecurringExpensesController, ExpensesController, RiderPayoutsController],
  providers: [ExpensesService],
  exports: [ExpensesService],
})
export class ExpensesModule {}
