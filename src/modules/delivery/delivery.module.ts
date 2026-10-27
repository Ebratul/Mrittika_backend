import { Module } from '@nestjs/common';

import {
  DeliveryPublicController,
  RidersAdminController,
  ZonesAdminController,
} from './delivery.controller.js';
import { DeliveryService } from './delivery.service.js';

@Module({
  controllers: [DeliveryPublicController, ZonesAdminController, RidersAdminController],
  providers: [DeliveryService],
})
export class DeliveryModule {}
