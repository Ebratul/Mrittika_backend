import { Inject, Injectable } from '@nestjs/common';

import type { Locale } from '../../common/i18n/locale.js';
import { NotificationChannel, NotificationStatus } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { SMS_PROVIDER, type SmsProvider } from '../auth/sms/sms.provider.js';
import { EMAIL_PROVIDER, type EmailProvider } from './email.provider.js';
import { isTemplateKey, renderStored, type TemplateKey, type TemplateVars } from './templates.js';

export const MAX_ATTEMPTS = 5;

/** What a Notification row's payload holds: the language, the variables and an email subject. */
export interface NotificationPayload<K extends TemplateKey = TemplateKey> {
  locale: Locale;
  vars: TemplateVars[K];
  subject: string;
}

@Injectable()
export class NotificationSender {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(SMS_PROVIDER) private readonly sms: SmsProvider,
    @Inject(EMAIL_PROVIDER) private readonly email: EmailProvider | null,
  ) {}

  /** One delivery attempt. Throws on failure so BullMQ retries; the last failure marks the row FAILED. */
  async send(notificationId: string, attempt: number): Promise<void> {
    const row = await this.prisma.notification.findUnique({ where: { id: notificationId } });
    if (row?.status !== NotificationStatus.PENDING) return;
    if (!isTemplateKey(row.template)) {
      await this.prisma.notification.update({
        where: { id: row.id },
        data: { status: NotificationStatus.FAILED, error: `unknown template ${row.template}` },
      });
      return;
    }
    const payload = row.payload as unknown as NotificationPayload;
    try {
      const text = renderStored(row.template, payload.locale, payload.vars);
      if (row.channel === NotificationChannel.SMS) await this.sms.send(row.to, text);
      else if (row.channel === NotificationChannel.EMAIL && this.email)
        await this.email.send(row.to, payload.subject, text);
      else throw new Error(`no provider for ${row.channel}`);
      await this.prisma.notification.update({
        where: { id: row.id },
        data: {
          status: NotificationStatus.SENT,
          sentAt: new Date(),
          attempts: attempt,
          error: null,
        },
      });
    } catch (error) {
      await this.prisma.notification.update({
        where: { id: row.id },
        data: {
          attempts: attempt,
          // Provider messages only; the text itself is never copied into the error.
          error: (error instanceof Error ? error.message : 'send failed').slice(0, 500),
          status: attempt >= MAX_ATTEMPTS ? NotificationStatus.FAILED : NotificationStatus.PENDING,
        },
      });
      throw error;
    }
  }

  /** PENDING rows that have waited over a minute, for the outbox sweep at startup. */
  async pendingIds(): Promise<string[]> {
    const rows = await this.prisma.notification.findMany({
      where: {
        status: NotificationStatus.PENDING,
        attempts: { lt: MAX_ATTEMPTS },
        createdAt: { lt: new Date(Date.now() - 60_000) },
      },
      select: { id: true },
      orderBy: { createdAt: 'asc' },
      take: 500,
    });
    return rows.map((row) => row.id);
  }
}
