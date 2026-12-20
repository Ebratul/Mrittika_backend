import { Module } from '@nestjs/common';

import { ExpensesModule } from '../expenses/expense.module.js';
import { InventoryModule } from '../inventory/inventory.module.js';
import { AccountsQueue } from './accounts.queue.js';

@Module({
  imports: [InventoryModule, ExpensesModule],
  providers: [AccountsQueue],
  exports: [AccountsQueue],
})
export class JobsModule {}
