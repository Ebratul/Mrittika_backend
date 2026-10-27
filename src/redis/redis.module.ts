import { Global, Module } from '@nestjs/common';

import { RateWindowService } from './rate-window.service.js';
import { RedisService } from './redis.service.js';
import { RedisThrottlerStorage } from './redis-throttler.storage.js';

@Global()
@Module({
  providers: [RedisService, RedisThrottlerStorage, RateWindowService],
  exports: [RedisService, RedisThrottlerStorage, RateWindowService],
})
export class RedisModule {}
