import { loadConfig } from '../config/env';
import { createDbClient } from './client';
import { runMigrations } from './migrator';
import { seedDatabase } from './seed';

async function main() {
  const config = loadConfig();
  const db = createDbClient({
    databaseUrl: config.databaseUrl,
    pgliteDataDir: config.pgliteDataDir,
  });

  try {
    const migResult = await runMigrations(db);
    const seedResult = await seedDatabase(db, config);
    console.log('[ZENPRO SEED] Database engine:', db.engine);
    console.log('[ZENPRO SEED] Migrations applied:', migResult.applied.length, 'skipped:', migResult.skipped.length);
    console.log('[ZENPRO SEED] Roles:', seedResult.rolesCount, 'Permissions:', seedResult.permissionsCount);
    console.log('[ZENPRO SEED] Initial school NPSN:', seedResult.schoolNpsn);
    console.log('[ZENPRO SEED] Dev admin seeded from env:', seedResult.devAdminSeeded);
  } finally {
    await db.close();
  }
}

main().catch((err) => {
  console.error('[ZENPRO SEED] Failed:', err);
  process.exit(1);
});
