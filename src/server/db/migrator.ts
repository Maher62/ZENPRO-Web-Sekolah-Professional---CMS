import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { DbClient } from './client';

export interface AppliedMigration {
  name: string;
  checksum: string;
  appliedAt: string;
}

export async function runMigrations(
  db: DbClient,
  migrationsRoot = path.resolve(process.cwd(), 'prisma/migrations')
): Promise<{ applied: string[]; skipped: string[] }> {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS _zenpro_migrations (
      name VARCHAR(255) PRIMARY KEY,
      checksum VARCHAR(128) NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  if (!fs.existsSync(migrationsRoot)) {
    throw new Error(`Migrations directory not found: ${migrationsRoot}`);
  }

  const dirs = fs
    .readdirSync(migrationsRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

  const existingResult = await db.query<{ name: string; checksum: string }>(
    'SELECT name, checksum FROM _zenpro_migrations ORDER BY name ASC'
  );
  const existingMap = new Map(existingResult.rows.map((r) => [r.name, r.checksum]));

  const applied: string[] = [];
  const skipped: string[] = [];

  for (const dirName of dirs) {
    const sqlPath = path.join(migrationsRoot, dirName, 'migration.sql');
    if (!fs.existsSync(sqlPath)) continue;

    const sql = fs.readFileSync(sqlPath, 'utf8');
    const checksum = crypto.createHash('sha256').update(sql).digest('hex');

    if (existingMap.has(dirName)) {
      const storedChecksum = existingMap.get(dirName);
      if (storedChecksum !== checksum) {
        throw new Error(
          `Migration checksum mismatch for ${dirName}. Refusing to mutate applied migration.`
        );
      }
      skipped.push(dirName);
      continue;
    }

    await db.transaction(async (tx) => {
      await tx.exec(sql);
      await tx.query(
        'INSERT INTO _zenpro_migrations (name, checksum) VALUES ($1, $2)',
        [dirName, checksum]
      );
    });
    applied.push(dirName);
  }

  return { applied, skipped };
}
