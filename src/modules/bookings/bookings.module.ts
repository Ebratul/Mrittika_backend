import { Module } from '@nestjs/common';

import { ContentModule } from '../content/content.module.js';
import { CustomersModule } from '../customers/customers.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { OrdersModule } from '../orders/orders.module.js';
import { BookingsAdminController, BookingsPublicController } from './bookings.controller.js';
import { BookingsService } from './bookings.service.js';

@Module({
  imports: [ContentModule, CustomersModule, NotificationsModule, OrdersModule],
  controllers: [BookingsPublicController, BookingsAdminController],
  providers: [BookingsService],
})
export class BookingsModule {}
