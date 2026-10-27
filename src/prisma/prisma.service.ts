import { Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';

import { AppConfig } from '../config/app-config.js';
import { PrismaClient } from '../generated/prisma/client.js';
import { softDeleteExtension } from './soft-delete.extension.js';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  /**
   * The client services use: reads skip soft-deleted rows (see soft-delete.extension.ts). The bare client
   * (`this`) sees every row and is for health checks, seeds and maintenance.
   */
  readonly db = this.$extends(softDeleteExtension);

  constructor(config: AppConfig, @InjectPinoLogger(PrismaService.name) logger: PinoLogger) {
    const logQueries = config.isDevelopment;
    super({
      adapter: new PrismaPg({
        connectionString: config.get('DATABASE_URL'),
        // Fail fast so /health reports the database as down instead of hanging.
        connectionTimeoutMillis: 2000,
      }),
      log: logQueries ? [{ emit: 'event', level: 'query' }] : [],
    });
    if (logQueries) {
      // The class type is fixed by `extends`, so it cannot see that query events were enabled above.
      (this as PrismaClient<'query'>).$on('query', (event) => {
        logger.debug({ query: event.query, durationMs: event.duration }, 'prisma query');
      });
    }
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
