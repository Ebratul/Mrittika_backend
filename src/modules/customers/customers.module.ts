import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module.js';
import { AddressesService } from './addresses.service.js';
import { AdminCustomersController } from './admin-customers.controller.js';
import { CustomerMeController } from './customer-me.controller.js';
import { CustomersService } from './customers.service.js';
import { WishlistService } from './wishlist.service.js';

@Module({
  imports: [AuthModule],
  controllers: [CustomerMeController, AdminCustomersController],
  providers: [CustomersService, AddressesService, WishlistService],
  exports: [CustomersService],
})
export class CustomersModule {}
