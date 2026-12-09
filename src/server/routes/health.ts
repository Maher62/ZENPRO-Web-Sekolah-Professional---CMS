import { Router } from 'express';
import type { DbClient } from '../db/client';

export function createHealthRouter(db: DbClient): Router {
  const router = Router();

  router.get('/', async (_req, res) => {
    try {
      const ping = await db.query<{ ok: number }>('SELECT 1 AS ok');
      const migs = await db.query<{ count: string }>(
        'SELECT COUNT(*)::text AS count FROM _zenpro_migrations'
      );
      res.json({
        status: ping.rows[0]?.ok === 1 ? 'ok' : 'degraded',
        database: {
          connected: true,
          engine: db.engine,
          migrationsApplied: Number.parseInt(migs.rows[0]?.count || '0', 10),
        },
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      console.error('[ZENPRO HEALTH] Database ping failed:', error);
      res.status(503).json({
        status: 'unhealthy',
        database: { connected: false, engine: db.engine },
        timestamp: new Date().toISOString(),
      });
    }
  });

  return router;
}
