import { describe, expect, it, vi } from 'vitest';

import { stubLogger, testConfig } from '../../../test/support/unit.js';
import { Clock } from '../../common/time/clock.js';
import { RecurrenceFrequency } from '../../generated/prisma/client.js';
import type { AuditService } from '../audit/audit.service.js';
import type { ExpensesService } from '../expenses/expenses.service.js';
import { isDue } from '../expenses/expenses.service.js';
import type { InventoryService } from '../inventory/inventory.service.js';
import { AccountsQueue } from './accounts.queue.js';

class FixedClock extends Clock {
  override now(): Date {
    // 2026-10-27 00:05 in Dhaka, when the snapshot job runs.
    return new Date('2026-10-26T18:05:00.000Z');
  }
}

function queue() {
  const inventory = { snapshot: vi.fn().mockResolvedValue(42) };
  const expenses = { post: vi.fn().mockResolvedValue({ date: '2026-10-27', posted: 2 }) };
  const audit = { record: vi.fn().mockResolvedValue(undefined) };
  const accounts = new AccountsQueue(
    testConfig({ NODE_ENV: 'test', QUEUE_WORKERS: 'false' }),
    inventory as unknown as InventoryService,
    expenses as unknown as ExpensesService,
    new FixedClock(),
    audit as unknown as AuditService,
    stubLogger() as never,
  );
  return { accounts, inventory, expenses, audit };
}

describe('AccountsQueue', () => {
  it("snapshots yesterday's stock and posts today's recurring expenses on Dhaka time", async () => {
    const { accounts, inventory, expenses } = queue();
    expect(await accounts.run('stock-snapshot')).toBe('stock snapshot 2026-10-26: 42 items');
    expect(inventory.snapshot).toHaveBeenCalledWith('2026-10-26');
    expect(await accounts.run('recurring-expenses')).toBe(
      'recurring expenses 2026-10-27: 2 posted',
    );
    expect(expenses.post).toHaveBeenCalledWith('2026-10-27');
  });

  it('runs a delayed job for the day it was scheduled on and audits it', async () => {
    const { accounts, inventory, audit } = queue();
    await accounts.run('stock-snapshot', new Date('2026-10-20T18:05:00.000Z'));
    expect(inventory.snapshot).toHaveBeenCalledWith('2026-10-20');
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ actorId: null, action: 'stock.snapshot', entityId: '2026-10-20' }),
    );
  });

  it('starts nothing when this process runs no queue workers', async () => {
    const { accounts } = queue();
    accounts.onApplicationBootstrap();
    await expect(accounts.onApplicationShutdown()).resolves.toBeUndefined();
  });
});

describe('isDue', () => {
  const day = (value: string) => new Date(`${value}T00:00:00.000Z`);
  const daily = {
    frequency: RecurrenceFrequency.DAILY,
    startDate: day('2026-10-01'),
    endDate: day('2026-10-31'),
  };
  const monthly = {
    frequency: RecurrenceFrequency.MONTHLY,
    startDate: day('2026-01-31'),
    endDate: null,
  };

  it('posts daily expenses inside their range only', () => {
    expect(isDue(daily, '2026-09-30')).toBe(false);
    expect(isDue(daily, '2026-10-01')).toBe(true);
    expect(isDue(daily, '2026-10-31')).toBe(true);
    expect(isDue(daily, '2026-11-01')).toBe(false);
  });

  it("posts monthly expenses on the start day, or the month's last day when it is shorter", () => {
    expect(isDue(monthly, '2026-01-31')).toBe(true);
    expect(isDue(monthly, '2026-02-27')).toBe(false);
    expect(isDue(monthly, '2026-02-28')).toBe(true);
    expect(isDue(monthly, '2026-04-30')).toBe(true);
    expect(isDue(monthly, '2026-05-30')).toBe(false);
    expect(isDue(monthly, '2025-12-31')).toBe(false);
  });
});
