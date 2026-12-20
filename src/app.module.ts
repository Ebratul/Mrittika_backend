import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { LoggerModule } from 'nestjs-pino';

import { throttleTracker } from './common/auth/login-backoff.js';
import { CacheModule } from './common/cache/cache.module.js';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter.js';
import { PaginatedEnvelopeInterceptor } from './common/interceptors/paginated-envelope.interceptor.js';
import { TimeoutInterceptor } from './common/interceptors/timeout.interceptor.js';
import { createValidationPipe } from './common/pipes/validation.pipe.js';
import { ClockModule } from './common/time/clock.module.js';
import { AppConfig } from './config/app-config.js';
import { ConfigModule } from './config/config.module.js';
import { loggerOptions } from './config/logger.options.js';
import { AuditModule } from './modules/audit/audit.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { AuthGuard } from './modules/auth/guards/auth.guard.js';
import { CsrfGuard } from './modules/auth/guards/csrf.guard.js';
import { PermissionsGuard } from './modules/auth/guards/permissions.guard.js';
import { BookingsModule } from './modules/bookings/booking.module.js';
import { CatalogModule } from './modules/catalog/catalog.module.js';
import { ChatbotModule } from './modules/chatbot/chatbot.module.js';
import { ContentModule } from './modules/content/content.module.js';
import { CustomersModule } from './modules/customers/customer.module.js';
import { DeliveryModule } from './modules/delivery/delivery.module.js';
import { ExpensesModule } from './modules/expenses/expense.module.js';
import { HealthModule } from './modules/health/health.module.js';
import { InventoryModule } from './modules/inventory/inventory.module.js';
import { JobsModule } from './modules/jobs/job.module.js';
import { MediaModule } from './modules/media/media.module.js';
import { MenusModule } from './modules/menus/menu.module.js';
import { OrdersModule } from './modules/orders/order.module.js';
import { OnlinePaymentsModule } from './modules/payments/payment.module.js';
import { PurchasesModule } from './modules/purchases/purchase.module.js';
import { ReportsModule } from './modules/reports/report.module.js';
import { UsersModule } from './modules/users/user.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { RedisModule } from './redis/redis.module.js';
import { RedisThrottlerStorage } from './redis/redis-throttler.storage.js';

@Module({
  imports: [
    ConfigModule,
    ClockModule,
    LoggerModule.forRootAsync({ inject: [AppConfig], useFactory: loggerOptions }),
    ThrottlerModule.forRootAsync({
      inject: [AppConfig, RedisThrottlerStorage],
      useFactory: (config: AppConfig, storage: RedisThrottlerStorage) => ({
        throttlers: [{ ttl: config.get('THROTTLE_TTL'), limit: config.get('THROTTLE_LIMIT') }],
        storage,
        getTracker: (request: Record<string, unknown>) =>
          throttleTracker(typeof request.ip === 'string' ? request.ip : null),
      }),
    }),
    PrismaModule,
    RedisModule,
    AuditModule,
    CacheModule,
    MediaModule,
    AuthModule,
    UsersModule,
    CustomersModule,
    CatalogModule,
    MenusModule,
    ContentModule,
    ChatbotModule,
    DeliveryModule,
    OrdersModule,
    OnlinePaymentsModule,
    BookingsModule,
    InventoryModule,
    PurchasesModule,
    ExpensesModule,
    ReportsModule,
    JobsModule,
    HealthModule,
  ],
  providers: [
    // Global guards run in this order: rate limit, CSRF on cookie routes, authentication, permissions.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useExisting: CsrfGuard },
    { provide: APP_GUARD, useExisting: AuthGuard },
    { provide: APP_GUARD, useExisting: PermissionsGuard },
    { provide: APP_PIPE, useFactory: createValidationPipe },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    { provide: APP_INTERCEPTOR, useClass: TimeoutInterceptor },
    { provide: APP_INTERCEPTOR, useClass: PaginatedEnvelopeInterceptor },
  ],
})
export class AppModule {}
