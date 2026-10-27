import {
  Injectable,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { type Job, Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';

import { Clock } from '../../common/time/clock.js';
import { dateColumn, dayOf, dhakaDate } from '../../common/time/dhaka.js';
import { AppConfig } from '../../config/app-config.js';
import { AuditService } from '../audit/audit.service.js';
import { AuditAction, AuditEntity } from '../audit/audit-actions.js';
import { ExpensesService } from '../expenses/expenses.service.js';
import { InventoryService } from '../inventory/inventory.service.js';

const ACCOUNTS_QUEUE = 'accounts';
const DAY_MS = 24 * 60 * 60_000;

/** Nightly jobs on Dhaka time: yesterday's stock snapshot just after midnight, then today's recurring expenses. */
const SCHEDULES = [
  { id: 'stock-snapshot', pattern: '5 0 * * *' },
  { id: 'recurring-expenses', pattern: '10 0 * * *' },
] as const;
type AccountsJobName = (typeof SCHEDULES)[number]['id'];

/**
 * Repeatable BullMQ jobs for the accounts. Both are idempotent (snapshots are upserts, postings have a unique
 * key), so a retry or a second worker never doubles anything. Runs only where QUEUE_WORKERS is on.
 */
@Injectable()
export class AccountsQueue implements OnApplicationBootstrap, OnApplicationShutdown {
  private queue: Queue | null = null;
  private worker: Worker | null = null;
  private readonly connections: Redis[] = [];

  constructor(
    private readonly config: AppConfig,
    private readonly inventory: InventoryService,
    private readonly expenses: ExpensesService,
    private readonly clock: Clock,
    private readonly audit: AuditService,
    @InjectPinoLogger(AccountsQueue.name) private readonly logger: PinoLogger,
  ) {}

  private connection(): Redis {
    const redis = new Redis(this.config.get('REDIS_URL'), { maxRetriesPerRequest: null });
    redis.on('error', (error: Error) => {
      this.logger.warn({ err: error }, 'Accounts queue Redis error');
    });
    this.connections.push(redis);
    return redis;
  }

  /**
   * One job for the day it was scheduled on (`at`), not the day a delayed worker picks it up. Each run leaves an
   * audit row without an actor: these are money and stock rows nobody typed.
   */
  async run(name: AccountsJobName, at: Date = this.clock.now()): Promise<string> {
    const today = dhakaDate(at);
    if (name === 'stock-snapshot') {
      const yesterday = dayOf(new Date(dateColumn(today).getTime() - DAY_MS));
      const items = await this.inventory.snapshot(yesterday);
      await this.audit.record({
        actorId: null,
        action: AuditAction.StockSnapshot,
        entity: AuditEntity.StockDaySnapshot,
        entityId: yesterday,
        after: { date: yesterday, items },
      });
      return `stock snapshot ${yesterday}: ${String(items)} items`;
    }
    const result = await this.expenses.post(today);
    await this.audit.record({
      actorId: null,
      action: AuditAction.RecurringExpensePost,
      entity: AuditEntity.Expense,
      entityId: today,
      after: result,
    });
    return `recurring expenses ${today}: ${String(result.posted)} posted`;
  }

  onApplicationBootstrap(): void {
    if (!this.config.get('QUEUE_WORKERS')) return;
    this.queue = new Queue(ACCOUNTS_QUEUE, {
      connection: this.connection(),
      defaultJobOptions: {
        attempts: 5,
        backoff: { type: 'exponential', delay: 60_000 },
        removeOnComplete: 100,
        removeOnFail: 500,
      },
    });
    this.worker = new Worker(
      ACCOUNTS_QUEUE,
      async (job: Job) => {
        const summary = await this.run(job.name as AccountsJobName, new Date(job.timestamp));
        this.logger.info({ job: job.name }, summary);
      },
      { connection: this.connection(), concurrency: 1 },
    );
    this.worker.on('failed', (job, error) => {
      this.logger.error({ err: error, job: job?.name }, 'Accounts job failed');
    });
    // Registering a schedule is idempotent; in the background so startup never waits on Redis.
    const queue = this.queue;
    void Promise.all(
      SCHEDULES.map((schedule) =>
        queue.upsertJobScheduler(
          schedule.id,
          { pattern: schedule.pattern, tz: 'Asia/Dhaka' },
          { name: schedule.id },
        ),
      ),
    ).catch((error: unknown) => {
      this.logger.warn(
        { err: error },
        'Could not register the nightly accounts jobs; they register on the next start',
      );
    });
  }

  async onApplicationShutdown(): Promise<void> {
    const reachable = this.connections.every((redis) => redis.status === 'ready');
    if (!reachable) for (const redis of this.connections) redis.disconnect();
    await this.worker?.close(!reachable);
    await this.queue?.close();
    await Promise.all(
      this.connections
        .filter((redis) => redis.status !== 'end')
        .map((redis) => redis.quit().catch(() => undefined)),
    );
  }
}
