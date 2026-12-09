import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createApiApp } from './app';
import {
  isWeakSessionSecret,
  loadConfig,
  parseTrustProxySetting,
  validateProductionConfig,
} from './config/env';
import { createDbClient } from './db/client';
import { runMigrations } from './db/migrator';
import { seedDatabase } from './db/seed';
import { buildContentSecurityPolicy } from './middleware/securityHeaders';

const STRONG_PROD_SECRET = crypto.randomBytes(32).toString('hex');

test('Phase 10.3 Security: Fail-closed production environment validation rejects insecure settings', () => {
  // Missing SESSION_SECRET in production must fail
  assert.throws(
    () =>
      loadConfig({
        nodeEnv: 'production',
        databaseUrl: 'postgresql://zenpro:pass@127.0.0.1:5432/zenpro_school',
        sessionSecret: '',
        bcryptCost: 12,
        trustProxy: 'loopback',
      }),
    /SESSION_SECRET/
  );

  // Weak or placeholder SESSION_SECRET in production must fail
  assert.equal(isWeakSessionSecret('short'), true);
  assert.equal(isWeakSessionSecret('changeme_this_is_a_very_long_placeholder_secret_12345'), true);
  assert.equal(isWeakSessionSecret('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'), true);
  assert.equal(isWeakSessionSecret(STRONG_PROD_SECRET), false);

  assert.throws(
    () =>
      loadConfig({
        nodeEnv: 'production',
        databaseUrl: 'postgresql://zenpro:pass@127.0.0.1:5432/zenpro_school',
        sessionSecret: 'replace-with-your-secret-value-1234567890',
        bcryptCost: 12,
        trustProxy: 'loopback',
      }),
    /SESSION_SECRET/
  );

  // Missing or invalid DATABASE_URL in production must fail
  assert.throws(
    () =>
      loadConfig({
        nodeEnv: 'production',
        databaseUrl: '',
        sessionSecret: STRONG_PROD_SECRET,
        bcryptCost: 12,
        trustProxy: 'loopback',
      }),
    /DATABASE_URL/
  );

  // Wildcard TRUST_PROXY=true in production must fail
  assert.throws(() => parseTrustProxySetting('true', 'production'), /TRUST_PROXY/);
  assert.throws(
    () =>
      loadConfig({
        nodeEnv: 'production',
        databaseUrl: 'postgresql://zenpro:pass@127.0.0.1:5432/zenpro_school',
        sessionSecret: STRONG_PROD_SECRET,
        bcryptCost: 12,
        trustProxy: true,
      }),
    /TRUST_PROXY/
  );

  // Low bcryptCost or dev seed credentials in production must fail
  assert.throws(
    () =>
      loadConfig({
        nodeEnv: 'production',
        databaseUrl: 'postgresql://zenpro:pass@127.0.0.1:5432/zenpro_school',
        sessionSecret: STRONG_PROD_SECRET,
        bcryptCost: 6,
        trustProxy: 'loopback',
      }),
    /BCRYPT_COST/
  );

  assert.throws(
    () =>
      loadConfig({
        nodeEnv: 'production',
        databaseUrl: 'postgresql://zenpro:pass@127.0.0.1:5432/zenpro_school',
        sessionSecret: STRONG_PROD_SECRET,
        bcryptCost: 12,
        trustProxy: 'loopback',
        seedDevAdminEmail: 'dev@example.com',
        seedDevAdminPassword: 'DevPassword#2026!',
      }),
    /SEED_DEV_ADMIN/
  );

  // Valid production configuration passes and defaults ALLOW_FIRST_RUN_SETUP to false
  const prevFirstRun = process.env.ALLOW_FIRST_RUN_SETUP;
  delete process.env.ALLOW_FIRST_RUN_SETUP;
  try {
    const validProd = loadConfig({
      nodeEnv: 'production',
      databaseUrl: 'postgresql://zenpro:pass@127.0.0.1:5432/zenpro_school',
      sessionSecret: STRONG_PROD_SECRET,
      bcryptCost: 12,
      trustProxy: 'loopback',
    });
    assert.equal(validProd.allowFirstRunSetup, false, 'Production must default allowFirstRunSetup to false');
    assert.equal(validProd.trustProxy, 'loopback');
    assert.doesNotThrow(() => validateProductionConfig(validProd));
  } finally {
    if (prevFirstRun !== undefined) process.env.ALLOW_FIRST_RUN_SETUP = prevFirstRun;
  }

  // Trust proxy parsing supports safe modes
  assert.equal(parseTrustProxySetting(undefined, 'production'), 'loopback');
  assert.equal(parseTrustProxySetting('false', 'production'), false);
  assert.equal(parseTrustProxySetting('1', 'production'), 1);
  assert.equal(parseTrustProxySetting('10.0.0.0/8', 'production'), '10.0.0.0/8');
});

test('Phase 10.3 Security: CSP policy protects production against clickjacking while keeping official embeds', () => {
  const prodHttpsCsp = buildContentSecurityPolicy({ isProduction: true, isHttps: true });
  assert.ok(prodHttpsCsp.includes("frame-ancestors 'self'"));
  assert.ok(prodHttpsCsp.includes("form-action 'self'"));
  assert.ok(prodHttpsCsp.includes('upgrade-insecure-requests'));
  assert.ok(prodHttpsCsp.includes('https://www.youtube-nocookie.com'));
  assert.ok(prodHttpsCsp.includes('https://www.instagram.com'));
  assert.ok(prodHttpsCsp.includes('https://www.facebook.com'));
  assert.ok(prodHttpsCsp.includes('https://www.tiktok.com'));
  assert.ok(prodHttpsCsp.includes('https://platform.twitter.com'));
  assert.ok(prodHttpsCsp.includes('https://www.openstreetmap.org'));
  assert.equal(prodHttpsCsp.includes('frame-src *'), false);

  // Non-production omits frame-ancestors so preview iframe continues working
  const devCsp = buildContentSecurityPolicy({ isProduction: false, isHttps: false });
  assert.equal(devCsp.includes('frame-ancestors'), false);
  assert.ok(devCsp.includes("form-action 'self'"));
});

test('Phase 10.3 Security: Concurrent bootstrap locking, HSTS/headers, X-Forwarded-For spoofing guard & WhatsApp validation', async () => {
  const tmpStorage = await fs.mkdtemp(path.join(os.tmpdir(), 'zenpro-p103-sec-'));
  const config = loadConfig({
    nodeEnv: 'test',
    databaseUrl: '',
    pgliteDataDir: 'memory://',
    bcryptCost: 6,
    allowFirstRunSetup: true,
    storageLocalRoot: tmpStorage,
    trustProxy: false, // Direct connection: untrusted X-Forwarded-For MUST be ignored
  });

  const db = await createDbClient(config);
  const migrationsDir = path.resolve(process.cwd(), 'prisma/migrations');
  await runMigrations(db, migrationsDir);
  await seedDatabase(db, config);

  const app = createApiApp(db, config);
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  try {
    // 1. Concurrent first-run bootstrap requests MUST produce only ONE Super Admin
    const [r1, r2] = await Promise.all([
      fetch(`${baseUrl}/api/v1/auth/bootstrap`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Forwarded-For': '203.0.113.99', // Spoofed header when trustProxy=false
        },
        body: JSON.stringify({
          fullName: 'First Admin Race A',
          email: 'admin-a@sekolah.test',
          password: 'StrongPassword#2026A!',
        }),
      }),
      fetch(`${baseUrl}/api/v1/auth/bootstrap`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Forwarded-For': '203.0.113.88',
        },
        body: JSON.stringify({
          fullName: 'First Admin Race B',
          email: 'admin-b@sekolah.test',
          password: 'StrongPassword#2026B!',
        }),
      }),
    ]);

    const statuses = [r1.status, r2.status].sort((a, b) => a - b);
    assert.deepEqual(
      statuses,
      [201, 409],
      `Expected exactly one 201 and one 409 on concurrent bootstrap, got ${statuses.join(', ')}`
    );

    const userCountRes = await db.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM users');
    assert.equal(Number(userCountRes.rows[0].count), 1, 'Database must contain exactly 1 bootstrapped user');

    // 2. Spoofed X-Forwarded-For MUST NOT be trusted when trustProxy is false
    const auditIpRes = await db.query<{ ip_address: string }>(
      "SELECT ip_address FROM audit_logs WHERE action = 'auth.bootstrap_super_admin' LIMIT 1"
    );
    assert.ok(auditIpRes.rows[0], 'Bootstrap audit log must exist');
    assert.notEqual(
      auditIpRes.rows[0].ip_address,
      '203.0.113.99',
      'Untrusted X-Forwarded-For header must not spoof recorded audit IP'
    );
    assert.notEqual(auditIpRes.rows[0].ip_address, '203.0.113.88');

    // Grab winning admin session
    const winnerRes = r1.status === 201 ? r1 : r2;
    const cookie = (winnerRes.headers.get('set-cookie') || '').split(';')[0];
    const winnerBody = (await winnerRes.json()) as { csrfToken: string };
    const adminHeaders = { Cookie: cookie, 'X-CSRF-Token': winnerBody.csrfToken };

    // 3. WhatsApp primary validation rejects invalid numbers & normalizes valid numbers
    const badWaRes = await fetch(`${baseUrl}/api/v1/admin/school-identity`, {
      method: 'PATCH',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        schoolName: 'SMK AL IHSAN KRIAN',
        npsn: '69990338',
        educationLevel: 'SMK',
        schoolStatus: 'SWASTA',
        city: 'Sidoarjo',
        province: 'Jawa Timur',
        country: 'Indonesia',
        whatsappPrimary: 'javascript:alert(1)',
      }),
    });
    assert.equal(badWaRes.status, 400, 'Invalid whatsappPrimary value must be rejected');

    const goodWaRes = await fetch(`${baseUrl}/api/v1/admin/school-identity`, {
      method: 'PATCH',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        schoolName: 'SMK AL IHSAN KRIAN',
        npsn: '69990338',
        educationLevel: 'SMK',
        schoolStatus: 'SWASTA',
        city: 'Sidoarjo',
        province: 'Jawa Timur',
        country: 'Indonesia',
        whatsappPrimary: '0812-3456-7890',
      }),
    });
    assert.equal(goodWaRes.status, 200);
    const idAfterWa = (await (await fetch(`${baseUrl}/api/v1/public/identity`)).json()) as {
      school: { whatsappPrimary: string | null };
    };
    assert.equal(idAfterWa.school.whatsappPrimary, '+6281234567890');

    // 4. Production headers verification (HSTS + X-Frame-Options + frame-ancestors on HTTPS)
    const prodConfig = loadConfig({
      nodeEnv: 'production',
      databaseUrl: 'postgresql://zenpro:pass@127.0.0.1:5432/zenpro_school',
      sessionSecret: STRONG_PROD_SECRET,
      bcryptCost: 10,
      trustProxy: 'loopback',
    });
    const prodApp = createApiApp(db, prodConfig);
    const prodServer = prodApp.listen(0);
    await new Promise<void>((resolve) => prodServer.once('listening', resolve));
    const prodBaseUrl = `http://127.0.0.1:${(prodServer.address() as AddressInfo).port}`;
    try {
      const prodHealth = await fetch(`${prodBaseUrl}/api/v1/health`, {
        headers: { 'X-Forwarded-Proto': 'https' },
      });
      assert.equal(prodHealth.status, 200);
      assert.equal(prodHealth.headers.get('x-frame-options'), 'SAMEORIGIN');
      assert.ok(
        (prodHealth.headers.get('strict-transport-security') || '').includes('max-age=31536000'),
        'Production HTTPS must emit HSTS header'
      );
      const prodCsp = prodHealth.headers.get('content-security-policy') || '';
      assert.ok(prodCsp.includes("frame-ancestors 'self'"));
      assert.ok(prodCsp.includes("form-action 'self'"));
      assert.ok(prodCsp.includes('upgrade-insecure-requests'));
    } finally {
      await new Promise<void>((resolve) => prodServer.close(() => resolve()));
    }
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await db.close();
    await fs.rm(tmpStorage, { recursive: true, force: true });
  }
});
