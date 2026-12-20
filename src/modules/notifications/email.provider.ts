import { Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';

import type { EmailProvider } from './notification.interface.js';

export const EMAIL_PROVIDER = Symbol('EMAIL_PROVIDER');

function maskEmail(address: string): string {
  const [local = '', domain = ''] = address.split('@');
  return `${local.slice(0, 1)}***@${domain}`;
}

/** Development and test stand-in: logs the message instead of sending it. Refused in production. */
@Injectable()
export class ConsoleEmailProvider implements EmailProvider {
  constructor(@InjectPinoLogger(ConsoleEmailProvider.name) private readonly logger: PinoLogger) {}

  send(to: string, subject: string, text: string): Promise<void> {
    this.logger.info({ to: maskEmail(to), subject, text }, 'Email (console provider, not sent)');
    return Promise.resolve();
  }
}
