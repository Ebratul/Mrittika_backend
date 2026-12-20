import { Module } from '@nestjs/common';

import { OrdersModule } from '../orders/order.module.js';
import { BkashClient } from './bkash.client.js';
import { OnlinePaymentsService } from './online-payments.service.js';
import { OnlinePaymentsController } from './payment.controller.js';

@Module({
  imports: [OrdersModule],
  controllers: [OnlinePaymentsController],
  providers: [OnlinePaymentsService, BkashClient],
})
export class OnlinePaymentsModule {}
