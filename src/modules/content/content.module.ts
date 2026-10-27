import { Module } from '@nestjs/common';

import { ContentService } from './content.service.js';
import { ContentAdminController, SettingsAdminController } from './content-admin.controller.js';
import { ContentPublicController } from './content-public.controller.js';
import { ReviewsService } from './reviews.service.js';
import { SettingsService } from './settings.service.js';

@Module({
  controllers: [ContentPublicController, ContentAdminController, SettingsAdminController],
  providers: [ContentService, ReviewsService, SettingsService],
  exports: [SettingsService],
})
export class ContentModule {}
