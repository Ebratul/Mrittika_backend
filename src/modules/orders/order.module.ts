import { Module } from '@nestjs/common';

import { ContentModule } from '../content/content.module.js';
import { CustomersModule } from '../customers/customer.module.js';
import { DocumentsModule } from '../documents/document.module.js';
import { NotificationsModule } from '../notifications/notification.module.js';
import {
  AdminOrdersReadController,
  AdminOrdersWriteController,
  AdminPaymentsController,
} from './admin-orders.controller.js';
import { CheckoutController } from './checkout.controller.js';
import { CheckoutService } from './checkout.service.js';
import { KitchenController, RiderController } from './field.controllers.js';
import { IdempotencyService } from './idempotency.service.js';
import { KitchenService } from './kitchen.service.js';
import { OrderFactory } from './order.factory.js';
import { OrdersService } from './order.service.js';
import { OrderLifecycleService } from './order-lifecycle.service.js';
import { PaymentsService } from './payments.service.js';
import { PricingService } from './pricing.service.js';
import { PublicLimitsService } from './public-limits.service.js';
import { RiderService } from './rider.service.js';
import { CustomerOrdersController, TrackingController } from './tracking.controller.js';
import { TrackingService } from './tracking.service.js';

@Module({
  imports: [ContentModule, CustomersModule, DocumentsModule, NotificationsModule],
  controllers: [
    CheckoutController,
    TrackingController,
    CustomerOrdersController,
    AdminOrdersReadController,
    AdminOrdersWriteController,
    AdminPaymentsController,
    KitchenController,
    RiderController,
  ],
  providers: [
    PricingService,
    PublicLimitsService,
    IdempotencyService,
    OrderFactory,
    OrderLifecycleService,
    CheckoutService,
    OrdersService,
    PaymentsService,
    RiderService,
    KitchenService,
    TrackingService,
  ],
  exports: [
    OrderFactory,
    OrderLifecycleService,
    PaymentsService,
    PublicLimitsService,
    TrackingService,
  ],
})
export class OrdersModule {}
