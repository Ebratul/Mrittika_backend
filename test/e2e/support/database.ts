import { execFileSync } from 'node:child_process';

import pg from 'pg';

async function onServer(sql: string): Promise<void> {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    await client.query(sql);
  } finally {
    await client.end();
  }
}

/**
 * A migrated database of a suite's own in the shared container, for suites whose numbers must not see other
 * suites' rows (seed counts, the demo cash book day).
 */
export async function suiteDatabase(
  name: string,
): Promise<{ url: string; drop: () => Promise<void> }> {
  const database = `${name}_${String(process.pid)}`;
  await onServer(`DROP DATABASE IF EXISTS "${database}" WITH (FORCE)`);
  await onServer(`CREATE DATABASE "${database}"`);
  const url = new URL(process.env.DATABASE_URL ?? '');
  url.pathname = `/${database}`;
  execFileSync('pnpm', ['exec', 'prisma', 'migrate', 'deploy'], {
    env: { ...process.env, DATABASE_URL: url.toString(), PRISMA_HIDE_UPDATE_MESSAGE: '1' },
    stdio: 'pipe',
  });
  return {
    url: url.toString(),
    drop: () => onServer(`DROP DATABASE IF EXISTS "${database}" WITH (FORCE)`),
  };
}
