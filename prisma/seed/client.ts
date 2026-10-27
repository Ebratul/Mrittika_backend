import { PrismaPg } from '@prisma/adapter-pg';

import { PrismaClient } from '../../src/generated/prisma/client.js';

export function createSeedClient(env: NodeJS.ProcessEnv): PrismaClient {
  const connectionString = env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL is not set');
  }
  return new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
}

/** Reads the id for a natural key looked up earlier in the same seed, failing loudly on a typo. */
export function idFor(ids: ReadonlyMap<string, string>, key: string): string {
  const id = ids.get(key);
  if (!id) {
    throw new Error(`Seed data refers to unknown key "${key}"`);
  }
  return id;
}
