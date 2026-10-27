// `pnpm db:seed:demo`: one demo cash book and stock day for report testing. Refuses to run in production.
import { existsSync } from 'node:fs';

import { createSeedClient } from './seed/client.js';
import { assertNotProduction, seedDemo } from './seed/demo.js';

if (existsSync('.env')) process.loadEnvFile('.env');

assertNotProduction(process.env);
const prisma = createSeedClient(process.env);
try {
  await seedDemo(prisma, process.env);
  console.log('db:seed:demo: demo day 2026-10-25 is in place');
} finally {
  await prisma.$disconnect();
}
