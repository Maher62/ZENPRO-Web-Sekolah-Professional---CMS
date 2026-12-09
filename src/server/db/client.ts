import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { Pool, type PoolClient } from 'pg';

export interface QueryResultRow {
  [column: string]: unknown;
}

export interface DbQueryResult<T = QueryResultRow> {
  rows: T[];
  rowCount: number;
}

export interface DbExecutor {
  query<T = QueryResultRow>(sql: string, params?: unknown[]): Promise<DbQueryResult<T>>;
  exec(sql: string): Promise<void>;
}

export interface DbClient extends DbExecutor {
  readonly engine: 'postgresql' | 'pglite';
  transaction<T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

class PgPoolAdapter implements DbClient {
  readonly engine = 'postgresql' as const;
  private pool: Pool;

  constructor(connectionString: string) {
    this.pool = new Pool({
      connectionString,
      max: 10,
      connectionTimeoutMillis: 15000,
    });
    this.pool.on('error', (err) => {
      console.error('[ZENPRO DB] Unexpected idle PostgreSQL client error:', err.message);
    });
  }

  async query<T = QueryResultRow>(
    sql: string,
    params: unknown[] = []
  ): Promise<DbQueryResult<T>> {
    const result = await this.pool.query(sql, params);
    return {
      rows: result.rows as T[],
      rowCount: result.rowCount ?? result.rows.length,
    };
  }

  async exec(sql: string): Promise<void> {
    await this.pool.query(sql);
  }

  async transaction<T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T> {
    const client: PoolClient = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const txExecutor: DbExecutor = {
        query: async <R = QueryResultRow>(sql: string, params: unknown[] = []) => {
          const res = await client.query(sql, params);
          return { rows: res.rows as R[], rowCount: res.rowCount ?? res.rows.length };
        },
        exec: async (sql: string) => {
          await client.query(sql);
        },
      };
      const value = await fn(txExecutor);
      await client.query('COMMIT');
      return value;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}

class PGliteAdapter implements DbClient {
  readonly engine = 'pglite' as const;
  private db: PGlite;

  constructor(dataDir: string) {
    if (dataDir !== 'memory://') {
      const resolvedDir = path.resolve(dataDir);
      fs.mkdirSync(resolvedDir, { recursive: true });
      this.db = new PGlite(resolvedDir);
    } else {
      this.db = new PGlite();
    }
  }

  async query<T = QueryResultRow>(
    sql: string,
    params: unknown[] = []
  ): Promise<DbQueryResult<T>> {
    await this.db.waitReady;
    const result = await this.db.query<T>(sql, params);
    return {
      rows: result.rows,
      rowCount: result.affectedRows ?? result.rows.length,
    };
  }

  async exec(sql: string): Promise<void> {
    await this.db.waitReady;
    await this.db.exec(sql);
  }

  async transaction<T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T> {
    await this.db.waitReady;
    return this.db.transaction(async (pgTx) => {
      const txExecutor: DbExecutor = {
        query: async <R = QueryResultRow>(sql: string, params: unknown[] = []) => {
          const res = await pgTx.query<R>(sql, params);
          return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
        },
        exec: async (sql: string) => {
          await pgTx.exec(sql);
        },
      };
      return fn(txExecutor);
    });
  }

  async close(): Promise<void> {
    await this.db.close();
  }
}

export interface CreateDbOptions {
  databaseUrl?: string;
  pgliteDataDir?: string;
}

export function createDbClient(options: CreateDbOptions): DbClient {
  const url = options.databaseUrl?.trim();
  if (url && (url.startsWith('postgres://') || url.startsWith('postgresql://'))) {
    return new PgPoolAdapter(url);
  }
  return new PGliteAdapter(options.pgliteDataDir || './data/zenpro-pg');
}
