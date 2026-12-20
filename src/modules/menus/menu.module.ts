import { Module } from '@nestjs/common';

import { MenusAdminController, MenusPublicController } from './menu.controller.js';
import { MenusService } from './menu.service.js';

@Module({
  controllers: [MenusPublicController, MenusAdminController],
  providers: [MenusService],
})
export class MenusModule {}
