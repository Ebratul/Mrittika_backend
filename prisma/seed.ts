// `pnpm db:seed`: reference data. Compiled by `nest build`, so it also runs in the image as
// `node dist/prisma/seed.js`.
import { existsSync } from 'node:fs';

import { createSeedClient } from './seed/client.js';
import { readSeedAdmin, seedReference } from './seed/reference.js';

if (existsSync('.env')) process.loadEnvFile('.env');

const admin = readSeedAdmin(process.env);
const prisma = createSeedClient(process.env);
try {
  await seedReference(prisma, admin);
  console.log('db:seed: reference data is in place');
} finally {
  await prisma.$disconnect();
}
