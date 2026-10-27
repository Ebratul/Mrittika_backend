import { Module } from '@nestjs/common';

import { InventoryModule } from '../inventory/inventory.module.js';
import { PurchasesController, SuppliersController } from './purchases.controller.js';
import { PurchasesService } from './purchases.service.js';

@Module({
  imports: [InventoryModule],
  controllers: [SuppliersController, PurchasesController],
  providers: [PurchasesService],
})
export class PurchasesModule {}
