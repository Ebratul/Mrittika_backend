import { Module } from '@nestjs/common';

import { AppConfig } from '../../../config/app-config.js';
import type { SmsProvider } from '../auth.interface.js';
import { ConsoleSmsProvider } from './console-sms.provider.js';
import { SMS_PROVIDER } from './sms.provider.js';

@Module({
  providers: [
    ConsoleSmsProvider,
    {
      provide: SMS_PROVIDER,
      inject: [AppConfig, ConsoleSmsProvider],
      useFactory: (config: AppConfig, consoleProvider: ConsoleSmsProvider): SmsProvider => {
        // The console provider logs one-time codes; refusing to boot beats leaking them or failing silently.
        if (config.isProduction) {
          throw new Error(
            `SMS_PROVIDER=${config.get('SMS_PROVIDER')} is not allowed in production; configure a real SMS gateway`,
          );
        }
        return consoleProvider;
      },
    },
  ],
  exports: [SMS_PROVIDER],
})
export class SmsModule {}
