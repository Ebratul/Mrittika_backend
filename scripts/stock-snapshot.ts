// `pnpm stock:snapshot --from 2026-10-01 --to 2026-10-25`: writes StockDaySnapshot rows for each day, as the
// nightly job does for yesterday; rerunning a day replaces its rows. In the image:
// `node dist/scripts/stock-snapshot.js --from … --to …`.
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { LoggerModule } from 'nestjs-pino';

import { ClockModule } from '../src/common/time/clock.module.js';
import { nextDay } from '../src/common/time/dhaka.js';
import { ConfigModule } from '../src/config/config.module.js';
import { AuditModule } from '../src/modules/audit/audit.module.js';
import { InventoryModule } from '../src/modules/inventory/inventory.module.js';
import { InventoryService } from '../src/modules/inventory/inventory.service.js';
import { PrismaModule } from '../src/prisma/prisma.module.js';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

@Module({
  imports: [
    ConfigModule,
    ClockModule,
    LoggerModule.forRoot({ pinoHttp: { level: 'warn' } }),
    PrismaModule,
    AuditModule,
    InventoryModule,
  ],
})
class SnapshotModule {}

function argument(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

const from = argument('from');
const to = argument('to') ?? from;
if (!from || !to || !DAY.test(from) || !DAY.test(to) || from > to) {
  console.error('Usage: pnpm stock:snapshot --from YYYY-MM-DD [--to YYYY-MM-DD]');
  process.exit(1);
}

const app = await NestFactory.createApplicationContext(SnapshotModule, { logger: false });
try {
  const inventory = app.get(InventoryService);
  for (let day = from; day <= to; day = nextDay(day)) {
    console.log(`stock:snapshot ${day}: ${String(await inventory.snapshot(day))} items`);
  }
} finally {
  await app.close();
}
