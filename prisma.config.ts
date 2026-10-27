import { existsSync } from 'node:fs';

import { defineConfig } from 'prisma/config';

// Docker and CI pass variables directly; a local .env is optional.
if (existsSync('.env')) process.loadEnvFile('.env');

export default defineConfig({
  schema: 'prisma/schema',
  migrations: {
    path: 'prisma/migrations',
    seed: 'node dist/prisma/seed.js',
  },
  datasource: {
    url: process.env.DATABASE_URL ?? '',
  },
});
