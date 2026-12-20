import { Module } from '@nestjs/common';

import { ContentModule } from '../content/content.module.js';
import { DocumentsModule } from '../documents/document.module.js';
import { InventoryModule } from '../inventory/inventory.module.js';
import { ReportsController } from './report.controller.js';
import { ReportsService } from './report.service.js';

@Module({
  imports: [ContentModule, DocumentsModule, InventoryModule],
  controllers: [ReportsController],
  providers: [ReportsService],
})
export class ReportsModule {}
