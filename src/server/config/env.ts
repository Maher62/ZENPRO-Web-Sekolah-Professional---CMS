import crypto from 'node:crypto';
import dotenv from 'dotenv';

dotenv.config();

export type TrustProxySetting = boolean | number | string;

export interface AppConfig {
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  appUrl: string;
  databaseUrl: string;
  pgliteDataDir: string;
  sessionSecret: string;
  sessionTtlHours: number;
  bcryptCost: number;
  allowFirstRunSetup: boolean;
  seedDevAdminEmail: string;
  seedDevAdminPassword: string;
  storageLocalRoot: string;
  storageDriver: 'local' | 's3';
  s3Endpoint: string;
  s3Bucket: string;
  s3Region: string;
  trustProxy: TrustProxySetting;
}

const fallbackSessionSecret = crypto.randomBytes(32).toString('hex');

const WEAK_SECRET_PATTERNS = [
  'changeme',
  'change-me',
  'change_me',
  'replace',
  'example',
  'secret',
  'password',
  'default',
  'zenpro',
  '123456',
  'abcdef',
];

export function parseTrustProxySetting(
  rawValue: string | undefined,
  nodeEnv: AppConfig['nodeEnv']
): TrustProxySetting {
  const raw = (rawValue ?? '').trim();
  if (!raw) {
    // Trust only local loopback reverse proxies (Caddy / Cloudflare Tunnel on 127.0.0.1 / ::1)
    return 'loopback';
  }
  const lower = raw.toLowerCase();
  if (lower === 'false' || lower === '0' || lower === 'off' || lower === 'none') {
    return false;
  }
  if (lower === 'true') {
    if (nodeEnv === 'production') {
      throw new Error(
        'Invalid TRUST_PROXY="true" in production. Use "loopback", "false", a specific hop count (e.g. "1"), or trusted proxy CIDR/IPs.'
      );
    }
    return true;
  }
  if (/^\d+$/.test(raw)) {
    const hops = Number.parseInt(raw, 10);
    if (hops >= 1 && hops <= 5) return hops;
    throw new Error('TRUST_PROXY numeric hop count must be between 1 and 5.');
  }
  return raw;
}

export function isWeakSessionSecret(secret: string): boolean {
  const trimmed = secret.trim();
  if (trimmed.length < 32) return true;
  const lower = trimmed.toLowerCase();
  if (WEAK_SECRET_PATTERNS.some((pattern) => lower.includes(pattern))) {
    return true;
  }
  // Reject repeated single-character or ultra-low-entropy strings
  if (new Set(trimmed).size < 10) return true;
  return false;
}

export function validateProductionConfig(config: AppConfig): void {
  if (config.nodeEnv !== 'production') return;

  const errors: string[] = [];

  if (!config.sessionSecret || isWeakSessionSecret(config.sessionSecret)) {
    errors.push(
      'SESSION_SECRET must be explicitly configured in production with a strong random value (at least 32 characters and high entropy).'
    );
  }

  if (!config.databaseUrl || !/^postgres(ql)?:\/\//i.test(config.databaseUrl)) {
    errors.push(
      'DATABASE_URL must be explicitly configured with a valid postgres:// or postgresql:// connection string in production.'
    );
  }

  if (config.bcryptCost < 10) {
    errors.push('BCRYPT_COST must be at least 10 in production.');
  }

  if (config.trustProxy === true) {
    errors.push(
      'TRUST_PROXY cannot be "true" (wildcard) in production; use "loopback", a hop count, or explicit proxy IP/CIDR.'
    );
  }

  if (config.seedDevAdminEmail || config.seedDevAdminPassword) {
    errors.push(
      'SEED_DEV_ADMIN_EMAIL and SEED_DEV_ADMIN_PASSWORD must not be set in production.'
    );
  }

  if (errors.length > 0) {
    throw new Error(
      `[ZENPRO SECURITY] Production startup aborted due to invalid security configuration:\n- ${errors.join('\n- ')}`
    );
  }
}

export function loadConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  const rawEnv = overrides.nodeEnv ?? process.env.NODE_ENV;
  const nodeEnv: AppConfig['nodeEnv'] =
    rawEnv === 'production' || rawEnv === 'test' ? rawEnv : 'development';

  const parsedPort = Number.parseInt(process.env.PORT || '3000', 10);
  const parsedTtl = Number.parseInt(process.env.SESSION_TTL_HOURS || '12', 10);
  const defaultBcryptCost = nodeEnv === 'test' ? 6 : 12;
  const parsedBcrypt = Number.parseInt(
    process.env.BCRYPT_COST || String(defaultBcryptCost),
    10
  );
  const rawStorageDriver = (process.env.STORAGE_DRIVER || 'local').trim().toLowerCase();

  // Fail-closed in production: ALLOW_FIRST_RUN_SETUP defaults to false unless explicitly enabled
  const rawFirstRun = process.env.ALLOW_FIRST_RUN_SETUP;
  const defaultFirstRun =
    nodeEnv === 'production'
      ? (rawFirstRun || 'false').trim().toLowerCase() === 'true'
      : (rawFirstRun || 'true').trim().toLowerCase() !== 'false';

  const envSessionSecret = (process.env.SESSION_SECRET || '').trim();
  const resolvedSessionSecret =
    overrides.sessionSecret !== undefined
      ? overrides.sessionSecret.trim()
      : nodeEnv === 'production'
        ? envSessionSecret
        : envSessionSecret || fallbackSessionSecret;

  const resolvedTrustProxy =
    overrides.trustProxy !== undefined
      ? overrides.trustProxy
      : parseTrustProxySetting(process.env.TRUST_PROXY, nodeEnv);

  const config: AppConfig = {
    nodeEnv,
    port: Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 3000,
    appUrl: (process.env.APP_URL || 'http://localhost:3000').trim(),
    databaseUrl: (process.env.DATABASE_URL || '').trim(),
    pgliteDataDir: (process.env.PGLITE_DATA_DIR || './data/zenpro-pg').trim(),
    sessionSecret: resolvedSessionSecret,
    sessionTtlHours: Number.isFinite(parsedTtl) && parsedTtl > 0 ? parsedTtl : 12,
    bcryptCost:
      Number.isFinite(parsedBcrypt) && parsedBcrypt >= 4 && parsedBcrypt <= 14
        ? parsedBcrypt
        : defaultBcryptCost,
    allowFirstRunSetup: defaultFirstRun,
    seedDevAdminEmail: (process.env.SEED_DEV_ADMIN_EMAIL || '').trim(),
    seedDevAdminPassword: (process.env.SEED_DEV_ADMIN_PASSWORD || '').trim(),
    storageLocalRoot: (process.env.STORAGE_LOCAL_ROOT || './storage').trim(),
    storageDriver: rawStorageDriver === 's3' ? 's3' : 'local',
    s3Endpoint: (process.env.S3_ENDPOINT || '').trim(),
    s3Bucket: (process.env.S3_BUCKET || '').trim(),
    s3Region: (process.env.S3_REGION || 'auto').trim(),
    trustProxy: resolvedTrustProxy,
    ...overrides,
  };

  validateProductionConfig(config);
  return config;
}
