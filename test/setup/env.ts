import { inject } from 'vitest';

process.loadEnvFile('.env.test');
process.env.DATABASE_URL = inject('databaseUrl');
process.env.REDIS_URL = inject('redisUrl');
process.env.S3_ENDPOINT = inject('s3Endpoint');
process.env.MEDIA_PUBLIC_BASE_URL = `${inject('s3Endpoint')}/test-media`;
