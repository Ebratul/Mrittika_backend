import {
  Injectable,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import { type Job, Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';

import { AppConfig } from '../../config/app-config.js';
import { MAX_ATTEMPTS, NotificationSender } from './notification.sender.js';

const NOTIFICATION_QUEUE = 'notifications';
const SWEEP_INTERVAL_MS = 60_000;

export interface NotificationJob {
  notificationId: string;
}

/**
 * BullMQ on the API's Redis. The queue is created on init, so building the app for the OpenAPI export
 * connects to nothing; the worker runs in this process unless NOTIFICATIONS_WORKER=false, and can move to
 * its own process by starting the app there with the flag on.
 */
@Injectable()
export class NotificationQueue
  implements OnModuleInit, OnApplicationBootstrap, OnApplicationShutdown
{
  private queue: Queue<NotificationJob> | null = null;
  private worker: Worker<NotificationJob> | null = null;
  private readonly connections: Redis[] = [];
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly config: AppConfig,
    private readonly sender: NotificationSender,
    @InjectPinoLogger(NotificationQueue.name) private readonly logger: PinoLogger,
  ) {}

  /**
   * BullMQ gets its own connections instead of the shared client. The worker's blocking connection must
   * retry forever (BullMQ requires it); the producer fails fast, so a Redis outage makes adding a job fail
   * at once instead of holding a checkout request open.
   */
  private connection(role: 'producer' | 'worker'): Redis {
    const redis = new Redis(
      this.config.get('REDIS_URL'),
      role === 'worker'
        ? { maxRetriesPerRequest: null }
        : { maxRetriesPerRequest: 1, enableOfflineQueue: false, connectTimeout: 2000 },
    );
    redis.on('error', (error: Error) => {
      this.logger.warn({ err: error }, 'Notification queue Redis error');
    });
    this.connections.push(redis);
    return redis;
  }

  onModuleInit(): void {
    this.queue = new Queue<NotificationJob>(NOTIFICATION_QUEUE, {
      connection: this.connection('producer'),
      defaultJobOptions: {
        attempts: MAX_ATTEMPTS,
        backoff: { type: 'exponential', delay: 30_000 },
        removeOnComplete: 1000,
        removeOnFail: 5000,
      },
    });
  }

  onApplicationBootstrap(): void {
    if (!this.config.get('NOTIFICATIONS_WORKER')) return;
    this.worker = new Worker<NotificationJob>(
      NOTIFICATION_QUEUE,
      (job: Job<NotificationJob>) =>
        this.sender.send(job.data.notificationId, job.attemptsMade + 1),
      { connection: this.connection('worker'), concurrency: 4 },
    );
    this.worker.on('failed', (job, error) => {
      this.logger.warn(
        { err: error, notificationId: job?.data.notificationId },
        'Notification attempt failed',
      );
    });
    // Outbox: rows written while Redis was unreachable are queued again, now and every minute after. In
    // the background, so a database or Redis outage never stops the API from serving.
    void this.sweep();
    this.timer = setInterval(() => void this.sweep(), SWEEP_INTERVAL_MS);
    this.timer.unref();
  }

  private async sweep(): Promise<void> {
    if (!this.queue) return;
    try {
      for (const id of await this.sender.pendingIds()) {
        const job = await this.queue.getJob(id);
        // jobId = row id: an existing job is waiting or retrying; one in the failed set needs a retry.
        if (!job) await this.add(id);
        else if (await job.isFailed()) await job.retry();
      }
    } catch (error) {
      this.logger.warn(
        { err: error },
        'Notification outbox sweep failed; it runs again in a minute',
      );
    }
  }

  /** jobId = row id, so the same notification is never queued twice. */
  async add(notificationId: string): Promise<void> {
    if (!this.queue) throw new Error('Notification queue is not initialised');
    await this.queue.add('send', { notificationId }, { jobId: notificationId });
  }

  /** With Redis unreachable a graceful close would wait forever, so those connections are dropped first. */
  async onApplicationShutdown(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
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
