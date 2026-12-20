import { Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';

import { maskPhone } from '../../../common/phone/bd-phone.js';
import type { SmsProvider } from '../auth.interface.js';

/**
 * Development and test stand-in for an SMS gateway: writes the message to the log, including codes, so a
 * developer can sign in locally. SmsModule never builds it in production.
 */
@Injectable()
export class ConsoleSmsProvider implements SmsProvider {
  constructor(@InjectPinoLogger(ConsoleSmsProvider.name) private readonly logger: PinoLogger) {}

  send(to: string, text: string): Promise<void> {
    this.logger.info({ to: maskPhone(to), text }, 'SMS (console provider, not sent)');
    return Promise.resolve();
  }
}
