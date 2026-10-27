import { describe, expect, it, vi } from 'vitest';

import { stubLogger, testConfig } from '../../../test/support/unit.js';
import type { Notification } from '../../generated/prisma/client.js';
import type { PrismaService } from '../../prisma/prisma.service.js';
import { ConsoleEmailProvider } from './email.provider.js';
import { MAX_ATTEMPTS, NotificationSender } from './notification.sender.js';
import { createEmailProvider } from './notifications.module.js';

function row(overrides: Partial<Notification> = {}): Notification {
  return {
    id: 'n1',
    channel: 'SMS',
    to: '01712345678',
    template: 'order.delivered',
    payload: {
      locale: 'en',
      vars: { orderNo: 'MCS-000123' },
      subject: 'Mrittika order MCS-000123',
    },
    status: 'PENDING',
    attempts: 0,
    sentAt: null,
    error: null,
    orderId: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

function setup(stored: Notification | null, sms = vi.fn().mockResolvedValue(undefined)) {
  const update = vi.fn().mockResolvedValue(undefined);
  const findMany = vi.fn().mockResolvedValue([{ id: 'n9' }]);
  const prisma = {
    notification: {
      findUnique: vi.fn().mockResolvedValue(stored),
      update,
      findMany,
    },
  } as unknown as PrismaService;
  const email = { send: vi.fn().mockResolvedValue(undefined) };
  return {
    sender: new NotificationSender(prisma, { send: sms }, email),
    update,
    sms,
    email,
    findMany,
  };
}

describe('NotificationSender', () => {
  it('renders the template in the stored language and marks the row sent', async () => {
    const { sender, sms, update } = setup(row());
    await sender.send('n1', 1);
    expect(sms).toHaveBeenCalledWith(
      '01712345678',
      'Mrittika: order MCS-000123 has been delivered. Thank you!',
    );
    expect(update).toHaveBeenCalledWith({
      where: { id: 'n1' },
      data: expect.objectContaining({ status: 'SENT', attempts: 1, error: null }) as unknown,
    });
  });

  it('sends email rows through the email provider with the subject', async () => {
    const { sender, email, sms } = setup(row({ channel: 'EMAIL', to: 'customer@example.com' }));
    await sender.send('n1', 1);
    expect(email.send).toHaveBeenCalledWith(
      'customer@example.com',
      'Mrittika order MCS-000123',
      expect.stringContaining('delivered'),
    );
    expect(sms).not.toHaveBeenCalled();
  });

  it('keeps a failed row pending for the retry and fails it after the last attempt', async () => {
    const failing = vi.fn().mockRejectedValue(new Error('gateway timeout'));
    const first = setup(row(), failing);
    await expect(first.sender.send('n1', 1)).rejects.toThrow('gateway timeout');
    expect(first.update).toHaveBeenCalledWith({
      where: { id: 'n1' },
      data: { attempts: 1, error: 'gateway timeout', status: 'PENDING' },
    });
    const last = setup(row(), failing);
    await expect(last.sender.send('n1', MAX_ATTEMPTS)).rejects.toThrow();
    expect(last.update).toHaveBeenCalledWith({
      where: { id: 'n1' },
      data: expect.objectContaining({ status: 'FAILED', attempts: MAX_ATTEMPTS }) as unknown,
    });
  });

  it('skips rows already sent or gone, and fails unknown templates without sending', async () => {
    const sent = setup(row({ status: 'SENT' }));
    await sent.sender.send('n1', 2);
    expect(sent.sms).not.toHaveBeenCalled();
    const gone = setup(null);
    await gone.sender.send('n1', 1);
    expect(gone.update).not.toHaveBeenCalled();
    const unknown = setup(row({ template: 'otp.code' }));
    await unknown.sender.send('n1', 1);
    expect(unknown.sms).not.toHaveBeenCalled();
    expect(unknown.update).toHaveBeenCalledWith({
      where: { id: 'n1' },
      data: { status: 'FAILED', error: 'unknown template otp.code' },
    });
  });

  it('records a payload that no longer renders instead of crashing the job silently', async () => {
    const broken = setup(
      row({ template: 'order.received', payload: { locale: 'bn', vars: {}, subject: 's' } }),
    );
    await expect(broken.sender.send('n1', 1)).rejects.toThrow();
    expect(broken.sms).not.toHaveBeenCalled();
    expect(broken.update).toHaveBeenCalledWith({
      where: { id: 'n1' },
      data: expect.objectContaining({ attempts: 1, status: 'PENDING' }) as unknown,
    });
  });

  it('fails email rows when email is switched off', async () => {
    const update = vi.fn().mockResolvedValue(undefined);
    const prisma = {
      notification: {
        findUnique: vi.fn().mockResolvedValue(row({ channel: 'EMAIL', to: 'a@example.com' })),
        update,
      },
    } as unknown as PrismaService;
    const sender = new NotificationSender(prisma, { send: vi.fn() }, null);
    await expect(sender.send('n1', 1)).rejects.toThrow('no provider for EMAIL');
  });

  it('lists old pending rows for the outbox sweep', async () => {
    const { sender, findMany } = setup(null);
    expect(await sender.pendingIds()).toEqual(['n9']);
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ status: 'PENDING' }) as unknown }),
    );
  });
});

describe('createEmailProvider', () => {
  const consoleProvider = new ConsoleEmailProvider(stubLogger() as never);

  it('uses the console in development, nothing for none, and refuses the console in production', () => {
    expect(createEmailProvider(testConfig({ NODE_ENV: 'development' }), consoleProvider)).toBe(
      consoleProvider,
    );
    expect(createEmailProvider(testConfig({ EMAIL_PROVIDER: 'none' }), consoleProvider)).toBeNull();
    expect(() =>
      createEmailProvider(testConfig({ NODE_ENV: 'production' }), consoleProvider),
    ).toThrow(/not allowed in production/);
  });
});
