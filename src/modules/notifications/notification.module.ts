import { Module } from '@nestjs/common';

import { AppConfig } from '../../config/app-config.js';
import { SmsModule } from '../auth/sms/sms.module.js';
import { ConsoleEmailProvider, EMAIL_PROVIDER } from './email.provider.js';
import type { EmailProvider } from './notification.interface.js';
import { NotificationQueue } from './notification.queue.js';
import { NotificationSender } from './notification.sender.js';
import { NotificationsService } from './notification.service.js';

/** Email is optional: "none" leaves it out; the console provider would only log, so production refuses it. */
export function createEmailProvider(
  config: AppConfig,
  consoleProvider: ConsoleEmailProvider,
): EmailProvider | null {
  if (config.get('EMAIL_PROVIDER') === 'none') return null;
  if (config.isProduction) {
    throw new Error(
      'EMAIL_PROVIDER=console is not allowed in production; set EMAIL_PROVIDER=none or configure a provider',
    );
  }
  return consoleProvider;
}

@Module({
  imports: [SmsModule],
  providers: [
    ConsoleEmailProvider,
    {
      provide: EMAIL_PROVIDER,
      inject: [AppConfig, ConsoleEmailProvider],
      useFactory: createEmailProvider,
    },
    NotificationSender,
    NotificationQueue,
    NotificationsService,
  ],
  exports: [NotificationsService],
})
export class NotificationsModule {}
