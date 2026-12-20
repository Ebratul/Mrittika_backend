import { Module } from '@nestjs/common';

import { ContentModule } from '../content/content.module.js';
import { CustomersModule } from '../customers/customer.module.js';
import { NotificationsModule } from '../notifications/notification.module.js';
import { OrdersModule } from '../orders/order.module.js';
import { BookingsAdminController, BookingsPublicController } from './booking.controller.js';
import { BookingsService } from './booking.service.js';

@Module({
  imports: [ContentModule, CustomersModule, NotificationsModule, OrdersModule],
  controllers: [BookingsPublicController, BookingsAdminController],
  providers: [BookingsService],
})
export class BookingsModule {}
