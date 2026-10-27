import { Global, Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';

import { CacheController } from './cache.controller.js';
import { CacheVersionService } from './cache-version.service.js';
import { PublicCacheInterceptor } from './public-cache.js';

@Global()
@Module({
  controllers: [CacheController],
  providers: [CacheVersionService, { provide: APP_INTERCEPTOR, useClass: PublicCacheInterceptor }],
  exports: [CacheVersionService],
})
export class CacheModule {}
