import crypto from 'node:crypto';
import type { AppConfig } from '../config/env';
import type { DbClient, DbExecutor } from '../db/client';
import { hashPassword, validatePasswordStrength, verifyPassword } from '../security/password';
import { generateOpaqueToken, hashToken } from '../security/token';
import { writeAuditLog } from './auditService';
import { buildVersionedMediaUrl } from './brandingService';
import type { AuthUser, BootstrapStatusResponse, RoleCode } from '../../shared/types';

export const MAX_LOGIN_FAILURES = 5;
export const LOCKOUT_MINUTES = 15;

export interface RequestMeta {
  ipAddress: string;
  userAgent: string | null;
}

export interface SessionContext {
  user: AuthUser;
  sessionId: string;
  csrfToken: string;
  expiresAt: string;
  lastActiveAt: string;
  authMode: 'cookie' | 'bearer';
}

export class AuthServiceError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    public readonly details?: Record<string, unknown>
  ) {
    super(message);
    this.name = 'AuthServiceError';
  }
}

async function loadUserAuthProfile(db: DbExecutor, userId: string): Promise<AuthUser | null> {
  const userRes = await db.query<{
    id: string;
    email: string;
    full_name: string;
    is_active: boolean;
    last_login_at: Date | string | null;
  }>(
    `SELECT id, email, full_name, is_active, last_login_at
     FROM users
     WHERE id = $1 AND deleted_at IS NULL`,
    [userId]
  );
  if (userRes.rows.length === 0) return null;
  const row = userRes.rows[0];

  const rolesRes = await db.query<{ code: RoleCode }>(
    `SELECT r.code
     FROM roles r
     INNER JOIN user_roles ur ON ur.role_id = r.id
     WHERE ur.user_id = $1
     ORDER BY r.code ASC`,
    [userId]
  );

  const permsRes = await db.query<{ code: string }>(
    `SELECT DISTINCT p.code
     FROM permissions p
     INNER JOIN role_permissions rp ON rp.permission_id = p.id
     INNER JOIN user_roles ur ON ur.role_id = rp.role_id
     WHERE ur.user_id = $1
     ORDER BY p.code ASC`,
    [userId]
  );

  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    isActive: row.is_active,
    lastLoginAt: row.last_login_at ? new Date(row.last_login_at).toISOString() : null,
    roles: rolesRes.rows.map((r) => r.code),
    permissions: permsRes.rows.map((p) => p.code),
  };
}

// Transaction-scoped advisory lock key dedicated to one-time Super Admin bootstrap
const BOOTSTRAP_ADVISORY_LOCK_KEY = 726391841;
let bootstrapSerialQueue: Promise<unknown> = Promise.resolve();

export async function getBootstrapStatus(
  db: DbClient,
  config: AppConfig
): Promise<BootstrapStatusResponse> {
  // Count all users (including soft-deleted) so deleting accounts never re-opens public bootstrap
  const countRes = await db.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM users');
  const schoolRes = await db.query<{
    school_name: string;
    npsn: string;
    logo_asset_id: string | null;
    setup_completed: boolean | null;
    updated_at: Date | string;
  }>(
    'SELECT school_name, npsn, logo_asset_id, setup_completed, updated_at FROM school_settings ORDER BY created_at ASC LIMIT 1'
  );
  const userCount = Number.parseInt(countRes.rows[0]?.count || '0', 10);
  const school = schoolRes.rows[0];
  const version = school ? String(new Date(school.updated_at).getTime()) : '0';

  return {
    initialized: userCount > 0,
    allowFirstRunSetup: config.allowFirstRunSetup && userCount === 0,
    schoolName: school?.school_name || 'Portal Sekolah',
    npsn: school?.npsn || '',
    logoUrl: school ? buildVersionedMediaUrl(school.logo_asset_id, version) : null,
    setupCompleted: Boolean(school?.setup_completed),
  };
}

export interface InitialSchoolSetupInput {
  schoolName?: string;
  npsn?: string;
  educationLevel?: string;
  schoolStatus?: 'NEGERI' | 'SWASTA';
  city?: string;
  province?: string;
  principalName?: string;
  email?: string;
  phone?: string;
  taglineId?: string;
  primaryColor?: string;
  accentColor?: string;
}

export async function bootstrapSuperAdmin(
  db: DbClient,
  config: AppConfig,
  input: { fullName: string; email: string; password: string; initialSchool?: InitialSchoolSetupInput },
  meta: RequestMeta
): Promise<{
  user: AuthUser;
  rawSessionToken: string;
  csrfToken: string;
  sessionId: string;
  expiresAt: string;
}> {
  if (!config.allowFirstRunSetup) {
    throw new AuthServiceError(
      403,
      'BOOTSTRAP_DISABLED',
      'First-run administrator setup is disabled on this server.'
    );
  }

  const strength = validatePasswordStrength(input.password);
  if (!strength.valid) {
    throw new AuthServiceError(400, 'WEAK_PASSWORD', strength.errors[0], {
      errors: strength.errors,
    });
  }

  const normalizedEmail = input.email.trim().toLowerCase();
  const fullName = input.fullName.trim();
  const passwordHash = await hashPassword(input.password, config.bcryptCost);

  const runSerialized = async () =>
    db.transaction(async (tx) => {
      // Acquire PostgreSQL transaction-scoped advisory lock so concurrent requests
      // across multiple connections/instances cannot race to create two first-run Super Admins.
      await tx.query('SELECT pg_advisory_xact_lock($1)', [BOOTSTRAP_ADVISORY_LOCK_KEY]);

      const existingCountRes = await tx.query<{ count: string }>(
        'SELECT COUNT(*)::text AS count FROM users'
      );
      const existingCount = Number.parseInt(existingCountRes.rows[0]?.count || '0', 10);
      if (existingCount > 0) {
        throw new AuthServiceError(
          409,
          'ALREADY_INITIALIZED',
          'An administrator account has already been initialized.'
        );
      }

      const superRoleRes = await tx.query<{ id: string }>(
        "SELECT id FROM roles WHERE code = 'SUPER_ADMIN'"
      );
    if (superRoleRes.rows.length === 0) {
      throw new AuthServiceError(
        500,
        'ROLES_NOT_SEEDED',
        'System roles are not initialized. Run database seed first.'
      );
    }

    const userId = crypto.randomUUID();
    await tx.query(
      `INSERT INTO users (id, email, full_name, password_hash, is_active, last_login_at)
       VALUES ($1, $2, $3, $4, TRUE, NOW())`,
      [userId, normalizedEmail, fullName, passwordHash]
    );

    await tx.query('INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2)', [
      userId,
      superRoleRes.rows[0].id,
    ]);

    const rawSessionToken = generateOpaqueToken(32);
    const tokenHash = hashToken(rawSessionToken);
    const csrfToken = generateOpaqueToken(24);
    const sessionId = crypto.randomUUID();
    const expiresAtDate = new Date(Date.now() + config.sessionTtlHours * 3600 * 1000);

    await tx.query(
      `INSERT INTO sessions (id, user_id, token_hash, csrf_token, ip_address, user_agent, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        sessionId,
        userId,
        tokenHash,
        csrfToken,
        meta.ipAddress,
        meta.userAgent ? meta.userAgent.slice(0, 500) : null,
        expiresAtDate.toISOString(),
      ]
    );

    // Apply optional initial school configuration provided during first-run wizard
    if (input.initialSchool && Object.keys(input.initialSchool).length > 0) {
      const cfg = input.initialSchool;
      const existingSchool = await tx.query<{ id: string }>(
        'SELECT id FROM school_settings ORDER BY created_at ASC LIMIT 1'
      );
      if (existingSchool.rows.length > 0) {
        await tx.query(
          `UPDATE school_settings
           SET school_name = COALESCE($1, school_name),
               npsn = COALESCE($2, npsn),
               education_level = COALESCE($3, education_level),
               school_status = COALESCE($4, school_status),
               city = COALESCE($5, city),
               province = COALESCE($6, province),
               principal_name = COALESCE($7, principal_name),
               email = COALESCE($8, email),
               phone = COALESCE($9, phone),
               setup_completed = TRUE,
               updated_at = NOW()
           WHERE id = $10`,
          [
            cfg.schoolName || null,
            cfg.npsn || null,
            cfg.educationLevel || null,
            cfg.schoolStatus || null,
            cfg.city || null,
            cfg.province || null,
            cfg.principalName || null,
            cfg.email || null,
            cfg.phone || null,
            existingSchool.rows[0].id,
          ]
        );
      }
      const existingWeb = await tx.query<{ id: string }>(
        'SELECT id FROM website_settings ORDER BY created_at ASC LIMIT 1'
      );
      if (existingWeb.rows.length > 0) {
        const nextTitleId = cfg.schoolName ? `${cfg.schoolName} — Website Resmi Sekolah` : null;
        const nextTitleEn = cfg.schoolName ? `${cfg.schoolName} — Official School Website` : null;
        await tx.query(
          `UPDATE website_settings
           SET site_title_id = COALESCE($1, site_title_id),
               site_title_en = COALESCE($2, site_title_en),
               tagline_id = COALESCE($3, tagline_id),
               primary_color = COALESCE($4, primary_color),
               accent_color = COALESCE($5, accent_color),
               updated_at = NOW()
           WHERE id = $6`,
          [
            nextTitleId,
            nextTitleEn,
            cfg.taglineId || null,
            cfg.primaryColor || null,
            cfg.accentColor || null,
            existingWeb.rows[0].id,
          ]
        );
      }
    }

    await writeAuditLog(tx, {
      actorUserId: userId,
      actorEmail: normalizedEmail,
      action: 'auth.bootstrap_super_admin',
      entityType: 'user',
      entityId: userId,
      status: 'SUCCESS',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      metadata: {
        assignedRole: 'SUPER_ADMIN',
        fullName,
        configuredSchoolName: input.initialSchool?.schoolName || null,
      },
    });

    const user = await loadUserAuthProfile(tx, userId);
    if (!user) {
      throw new AuthServiceError(500, 'BOOTSTRAP_FAILED', 'Failed to load created administrator.');
    }

      return {
        user,
        rawSessionToken,
        csrfToken,
        sessionId,
        expiresAt: expiresAtDate.toISOString(),
      };
    });

  const next = bootstrapSerialQueue.then(runSerialized, runSerialized);
  bootstrapSerialQueue = next.catch(() => undefined);
  return next;
}

export async function loginWithPassword(
  db: DbClient,
  config: AppConfig,
  input: { email: string; password: string },
  meta: RequestMeta
): Promise<{
  user: AuthUser;
  rawSessionToken: string;
  csrfToken: string;
  sessionId: string;
  expiresAt: string;
}> {
  const normalizedEmail = input.email.trim().toLowerCase();

  // Check IP-level recent failures within lockout window (defense in depth)
  const ipFailureRes = await db.query<{ count: string }>(
    `SELECT COUNT(*)::text AS count
     FROM login_attempts
     WHERE ip_address = $1
       AND succeeded = FALSE
       AND created_at > NOW() - ($2 || ' minutes')::interval`,
    [meta.ipAddress, String(LOCKOUT_MINUTES)]
  );
  const recentIpFailures = Number.parseInt(ipFailureRes.rows[0]?.count || '0', 10);
  if (recentIpFailures >= MAX_LOGIN_FAILURES * 3) {
    throw new AuthServiceError(
      429,
      'IP_RATE_LIMITED',
      'Too many failed login attempts from this network. Please wait before trying again.',
      { retryAfterSeconds: LOCKOUT_MINUTES * 60 }
    );
  }

  const userRes = await db.query<{
    id: string;
    email: string;
    password_hash: string;
    is_active: boolean;
    locked_until: Date | string | null;
    failed_attempts: number;
  }>(
    `SELECT id, email, password_hash, is_active, locked_until, failed_attempts
     FROM users
     WHERE email = $1 AND deleted_at IS NULL`,
    [normalizedEmail]
  );

  const userRow = userRes.rows[0] ?? null;

  if (userRow?.locked_until) {
    const lockedUntilMs = new Date(userRow.locked_until).getTime();
    if (lockedUntilMs > Date.now()) {
      const retryAfterSeconds = Math.max(1, Math.ceil((lockedUntilMs - Date.now()) / 1000));
      await db.query(
        `INSERT INTO login_attempts (id, email, ip_address, succeeded, failure_reason)
         VALUES ($1, $2, $3, FALSE, 'ACCOUNT_LOCKED')`,
        [crypto.randomUUID(), normalizedEmail, meta.ipAddress]
      );
      await writeAuditLog(db, {
        actorUserId: userRow.id,
        actorEmail: normalizedEmail,
        action: 'auth.login.locked',
        entityType: 'user',
        entityId: userRow.id,
        status: 'DENIED',
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        metadata: { retryAfterSeconds },
      });
      throw new AuthServiceError(
        429,
        'ACCOUNT_LOCKED',
        'Account temporarily locked due to repeated failed login attempts. Try again later.',
        { retryAfterSeconds }
      );
    }
  }

  const passwordValid = await verifyPassword(input.password, userRow?.password_hash);

  if (!userRow || !passwordValid) {
    await db.transaction(async (tx) => {
      await tx.query(
        `INSERT INTO login_attempts (id, email, ip_address, succeeded, failure_reason)
         VALUES ($1, $2, $3, FALSE, $4)`,
        [
          crypto.randomUUID(),
          normalizedEmail,
          meta.ipAddress,
          userRow ? 'INVALID_PASSWORD' : 'UNKNOWN_ACCOUNT',
        ]
      );

      let lockedNow = false;
      if (userRow) {
        const nextFailures = userRow.failed_attempts + 1;
        lockedNow = nextFailures >= MAX_LOGIN_FAILURES;
        const lockedUntil = lockedNow
          ? new Date(Date.now() + LOCKOUT_MINUTES * 60 * 1000).toISOString()
          : null;
        await tx.query(
          `UPDATE users
           SET failed_attempts = $1,
               locked_until = $2,
               updated_at = NOW()
           WHERE id = $3`,
          [nextFailures, lockedUntil, userRow.id]
        );
      }

      await writeAuditLog(tx, {
        actorUserId: userRow?.id ?? null,
        actorEmail: normalizedEmail,
        action: lockedNow ? 'auth.login.lockout_triggered' : 'auth.login.failed',
        entityType: 'user',
        entityId: userRow?.id ?? null,
        status: 'FAILED',
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        metadata: {
          reason: userRow ? 'INVALID_CREDENTIALS' : 'UNKNOWN_ACCOUNT',
          lockedNow,
        },
      });
    });

    throw new AuthServiceError(
      401,
      'INVALID_CREDENTIALS',
      'Invalid email or password.'
    );
  }

  if (!userRow.is_active) {
    await writeAuditLog(db, {
      actorUserId: userRow.id,
      actorEmail: normalizedEmail,
      action: 'auth.login.inactive_account',
      entityType: 'user',
      entityId: userRow.id,
      status: 'DENIED',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
    throw new AuthServiceError(
      403,
      'ACCOUNT_INACTIVE',
      'This administrator account is currently deactivated. Contact your Super Admin.'
    );
  }

  return db.transaction(async (tx) => {
    await tx.query(
      `INSERT INTO login_attempts (id, email, ip_address, succeeded)
       VALUES ($1, $2, $3, TRUE)`,
      [crypto.randomUUID(), normalizedEmail, meta.ipAddress]
    );

    await tx.query(
      `UPDATE users
       SET failed_attempts = 0, locked_until = NULL, last_login_at = NOW(), updated_at = NOW()
       WHERE id = $1`,
      [userRow.id]
    );

    const rawSessionToken = generateOpaqueToken(32);
    const tokenHash = hashToken(rawSessionToken);
    const csrfToken = generateOpaqueToken(24);
    const sessionId = crypto.randomUUID();
    const expiresAtDate = new Date(Date.now() + config.sessionTtlHours * 3600 * 1000);

    await tx.query(
      `INSERT INTO sessions (id, user_id, token_hash, csrf_token, ip_address, user_agent, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        sessionId,
        userRow.id,
        tokenHash,
        csrfToken,
        meta.ipAddress,
        meta.userAgent ? meta.userAgent.slice(0, 500) : null,
        expiresAtDate.toISOString(),
      ]
    );

    await writeAuditLog(tx, {
      actorUserId: userRow.id,
      actorEmail: normalizedEmail,
      action: 'auth.login.success',
      entityType: 'session',
      entityId: sessionId,
      status: 'SUCCESS',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    const user = await loadUserAuthProfile(tx, userRow.id);
    if (!user) {
      throw new AuthServiceError(500, 'AUTH_LOAD_FAILED', 'Unable to load user profile.');
    }

    return {
      user,
      rawSessionToken,
      csrfToken,
      sessionId,
      expiresAt: expiresAtDate.toISOString(),
    };
  });
}

export async function authenticateSessionToken(
  db: DbClient,
  rawToken: string,
  authMode: 'cookie' | 'bearer'
): Promise<SessionContext | null> {
  if (!rawToken || rawToken.length < 16) return null;
  const tokenHash = hashToken(rawToken);

  const sessionRes = await db.query<{
    id: string;
    user_id: string;
    csrf_token: string;
    expires_at: Date | string;
    last_active_at: Date | string;
  }>(
    `SELECT id, user_id, csrf_token, expires_at, last_active_at
     FROM sessions
     WHERE token_hash = $1
       AND revoked_at IS NULL
       AND expires_at > NOW()`,
    [tokenHash]
  );

  if (sessionRes.rows.length === 0) return null;
  const session = sessionRes.rows[0];

  const user = await loadUserAuthProfile(db, session.user_id);
  if (!user || !user.isActive) return null;

  await db.query('UPDATE sessions SET last_active_at = NOW() WHERE id = $1', [session.id]);

  return {
    user,
    sessionId: session.id,
    csrfToken: session.csrf_token,
    expiresAt: new Date(session.expires_at).toISOString(),
    lastActiveAt: new Date().toISOString(),
    authMode,
  };
}

export async function revokeSessionById(
  db: DbClient,
  sessionId: string,
  actor: { id: string; email: string },
  action: 'auth.logout' | 'sessions.revoke',
  meta: RequestMeta
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const res = await tx.query<{ id: string }>(
      `UPDATE sessions
       SET revoked_at = NOW()
       WHERE id = $1 AND revoked_at IS NULL
       RETURNING id`,
      [sessionId]
    );
    if (res.rows.length === 0) return false;

    await writeAuditLog(tx, {
      actorUserId: actor.id,
      actorEmail: actor.email,
      action,
      entityType: 'session',
      entityId: sessionId,
      status: 'SUCCESS',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
    return true;
  });
}

export async function changeOwnPassword(
  db: DbClient,
  config: AppConfig,
  actor: { id: string; email: string; currentSessionId: string },
  input: { currentPassword: string; newPassword: string; revokeOtherSessions?: boolean },
  meta: RequestMeta
): Promise<{ revokedOtherSessions: number }> {
  const userRes = await db.query<{ id: string; password_hash: string; is_active: boolean }>(
    `SELECT id, password_hash, is_active
     FROM users
     WHERE id = $1 AND deleted_at IS NULL`,
    [actor.id]
  );
  const row = userRes.rows[0];
  if (!row || !row.is_active) {
    throw new AuthServiceError(403, 'ACCOUNT_INACTIVE', 'Akun tidak aktif.');
  }

  const currentValid = await verifyPassword(input.currentPassword, row.password_hash);
  if (!currentValid) {
    await writeAuditLog(db, {
      actorUserId: actor.id,
      actorEmail: actor.email,
      action: 'auth.password.change_failed',
      entityType: 'user',
      entityId: actor.id,
      status: 'DENIED',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      metadata: { reason: 'CURRENT_PASSWORD_MISMATCH' },
    });
    throw new AuthServiceError(400, 'INVALID_CURRENT_PASSWORD', 'Kata sandi saat ini tidak cocok.');
  }

  const strength = validatePasswordStrength(input.newPassword);
  if (!strength.valid) {
    throw new AuthServiceError(400, 'WEAK_PASSWORD', strength.errors[0] || 'Kata sandi baru belum memenuhi kebijakan keamanan.', {
      policyErrors: strength.errors,
    });
  }

  const sameAsOld = await verifyPassword(input.newPassword, row.password_hash);
  if (sameAsOld) {
    throw new AuthServiceError(400, 'PASSWORD_REUSE', 'Kata sandi baru tidak boleh sama dengan kata sandi saat ini.');
  }

  const nextHash = await hashPassword(input.newPassword, config.bcryptCost);

  return db.transaction(async (tx) => {
    await tx.query(
      `UPDATE users
       SET password_hash = $1, updated_at = NOW()
       WHERE id = $2`,
      [nextHash, actor.id]
    );

    let revokedOtherSessions = 0;
    if (input.revokeOtherSessions !== false) {
      const revRes = await tx.query<{ id: string }>(
        `UPDATE sessions
         SET revoked_at = NOW()
         WHERE user_id = $1 AND id <> $2 AND revoked_at IS NULL
         RETURNING id`,
        [actor.id, actor.currentSessionId]
      );
      revokedOtherSessions = revRes.rows.length;
    }

    await writeAuditLog(tx, {
      actorUserId: actor.id,
      actorEmail: actor.email,
      action: 'auth.password.change',
      entityType: 'user',
      entityId: actor.id,
      status: 'SUCCESS',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      metadata: { revokedOtherSessions },
    });

    return { revokedOtherSessions };
  });
}

export async function revokeOtherUserSessions(
  db: DbClient,
  actor: { id: string; email: string; currentSessionId: string },
  meta: RequestMeta
): Promise<{ revokedCount: number }> {
  return db.transaction(async (tx) => {
    const revRes = await tx.query<{ id: string }>(
      `UPDATE sessions
       SET revoked_at = NOW()
       WHERE user_id = $1 AND id <> $2 AND revoked_at IS NULL
       RETURNING id`,
      [actor.id, actor.currentSessionId]
    );
    const revokedCount = revRes.rows.length;

    await writeAuditLog(tx, {
      actorUserId: actor.id,
      actorEmail: actor.email,
      action: 'auth.sessions.revoke_others',
      entityType: 'session',
      entityId: actor.currentSessionId,
      status: 'SUCCESS',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      metadata: { revokedCount },
    });

    return { revokedCount };
  });
}

