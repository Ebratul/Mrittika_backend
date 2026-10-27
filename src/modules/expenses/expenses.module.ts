import { Module } from '@nestjs/common';

import {
  ExpensesController,
  RecurringExpensesController,
  RiderPayoutsController,
} from './expenses.controller.js';
import { ExpensesService } from './expenses.service.js';

// RecurringExpensesController first: its /admin/expenses/recurring routes must match before /:id.
@Module({
  controllers: [RecurringExpensesController, ExpensesController, RiderPayoutsController],
  providers: [ExpensesService],
  exports: [ExpensesService],
})
export class ExpensesModule {}
