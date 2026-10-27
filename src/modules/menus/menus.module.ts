import { Module } from '@nestjs/common';

import { MenusAdminController, MenusPublicController } from './menus.controller.js';
import { MenusService } from './menus.service.js';

@Module({
  controllers: [MenusPublicController, MenusAdminController],
  providers: [MenusService],
})
export class MenusModule {}
