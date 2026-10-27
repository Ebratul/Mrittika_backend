import { inject } from 'vitest';

process.loadEnvFile('.env.test');
process.env.DATABASE_URL = inject('databaseUrl');
process.env.REDIS_URL = inject('redisUrl');
