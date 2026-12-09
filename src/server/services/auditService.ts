import crypto from 'node:crypto';
import type { DbExecutor } from '../db/client';
import { redactAuditMetadata } from '../security/redact';
import type { AuditLogEntry } from '../../shared/types';

export interface WriteAuditInput {
  actorUserId?: string | null;
  actorEmail?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  status?: 'SUCCESS' | 'DENIED' | 'FAILED';
  ipAddress?: string | null;
  userAgent?: string | null;
  metadata?: Record<string, unknown>;
}

export async function writeAuditLog(
  db: DbExecutor,
  input: WriteAuditInput
): Promise<string> {
  const id = crypto.randomUUID();
  const safeMetadata = redactAuditMetadata(input.metadata || {}) as Record<string, unknown>;
  await db.query(
    `INSERT INTO audit_logs (
      id, actor_user_id, actor_email, action, entity_type, entity_id,
      status, ip_address, user_agent, metadata
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb)`,
    [
      id,
      input.actorUserId ?? null,
      input.actorEmail ?? null,
      input.action,
      input.entityType,
      input.entityId ?? null,
      input.status ?? 'SUCCESS',
      input.ipAddress ?? null,
      input.userAgent ? input.userAgent.slice(0, 500) : null,
      JSON.stringify(safeMetadata),
    ]
  );
  return id;
}

export interface ListAuditLogsOptions {
  action?: string;
  entityType?: string;
  status?: string;
  search?: string;
  page?: number;
  pageSize?: number;
}

export async function listAuditLogs(
  db: DbExecutor,
  options: ListAuditLogsOptions = {}
): Promise<{ items: AuditLogEntry[]; total: number; page: number; pageSize: number }> {
  const page = Math.max(1, options.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, options.pageSize ?? 25));
  const offset = (page - 1) * pageSize;

  const whereClauses: string[] = [];
  const params: unknown[] = [];

  if (options.action) {
    params.push(options.action);
    whereClauses.push(`action = $${params.length}`);
  }
  if (options.entityType) {
    params.push(options.entityType);
    whereClauses.push(`entity_type = $${params.length}`);
  }
  if (options.status) {
    params.push(options.status);
    whereClauses.push(`status = $${params.length}`);
  }
  if (options.search) {
    params.push(`%${options.search.trim()}%`);
    const idx = params.length;
    whereClauses.push(
      `(COALESCE(actor_email, '') ILIKE $${idx} OR action ILIKE $${idx} OR entity_type ILIKE $${idx} OR COALESCE(entity_id, '') ILIKE $${idx})`
    );
  }

  const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

  const countRes = await db.query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM audit_logs ${whereSql}`,
    params
  );
  const total = Number.parseInt(countRes.rows[0]?.count || '0', 10);

  const listParams = [...params, pageSize, offset];
  const rowsRes = await db.query<{
    id: string;
    actor_user_id: string | null;
    actor_email: string | null;
    action: string;
    entity_type: string;
    entity_id: string | null;
    status: string;
    ip_address: string | null;
    user_agent: string | null;
    metadata: Record<string, unknown> | string;
    created_at: Date | string;
  }>(
    `SELECT id, actor_user_id, actor_email, action, entity_type, entity_id,
            status, ip_address, user_agent, metadata, created_at
     FROM audit_logs
     ${whereSql}
     ORDER BY created_at DESC
     LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
    listParams
  );

  const items: AuditLogEntry[] = rowsRes.rows.map((r) => ({
    id: r.id,
    actorUserId: r.actor_user_id,
    actorEmail: r.actor_email,
    action: r.action,
    entityType: r.entity_type,
    entityId: r.entity_id,
    status: r.status,
    ipAddress: r.ip_address,
    userAgent: r.user_agent,
    metadata:
      typeof r.metadata === 'string'
        ? (JSON.parse(r.metadata) as Record<string, unknown>)
        : r.metadata || {},
    createdAt: new Date(r.created_at).toISOString(),
  }));

  return { items, total, page, pageSize };
}
