import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { createApiApp } from './src/server/app';
import { loadConfig } from './src/server/config/env';
import { createDbClient } from './src/server/db/client';
import { runMigrations } from './src/server/db/migrator';
import { seedDatabase } from './src/server/db/seed';

async function startServer() {
  const config = loadConfig();
  const db = createDbClient({
    databaseUrl: config.databaseUrl,
    pgliteDataDir: config.pgliteDataDir,
  });

  // Execute versioned PostgreSQL migrations and idempotent Phase 1 foundation seed
  const migrationResult = await runMigrations(db);
  const seedResult = await seedDatabase(db, config);

  console.log(
    `[ZENPRO] PostgreSQL engine ready (${db.engine}) | migrations applied: ${migrationResult.applied.length}, skipped: ${migrationResult.skipped.length} | roles: ${seedResult.rolesCount}, permissions: ${seedResult.permissionsCount}`
  );

  const app = createApiApp(db, config);
  const isProd = config.nodeEnv === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir, { index: false }));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) return next();
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(503).send('Production build not found. Run npm run build.');
      }
    });
  }

  const server = app.listen(config.port, '0.0.0.0', () => {
    console.log(`[ZENPRO] Server listening on http://0.0.0.0:${config.port}`);
  });

  const shutdown = async () => {
    server.close(async () => {
      await db.close();
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

startServer().catch((err) => {
  console.error('[ZENPRO] Fatal startup error:', err);
  process.exit(1);
});
