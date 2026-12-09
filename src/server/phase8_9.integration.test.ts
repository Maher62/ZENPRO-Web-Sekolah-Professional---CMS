import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createApiApp } from './app';
import { loadConfig } from './config/env';
import { createDbClient } from './db/client';
import { runMigrations } from './db/migrator';
import { seedDatabase } from './db/seed';
import { normalizePublicAnalyticsPath } from './services/analyticsService';

function extractCookie(setCookieHeader: string | null): string {
  assert.ok(setCookieHeader, 'Expected Set-Cookie header');
  return setCookieHeader.split(';')[0];
}

test('Analytics path normalizer strictly accepts only public /id/ & /en/ routes', () => {
  assert.deepEqual(normalizePublicAnalyticsPath('/id/'), { locale: 'id', path: '/' });
  assert.deepEqual(normalizePublicAnalyticsPath('/en/profil?ref=home'), { locale: 'en', path: '/profil' });
  assert.deepEqual(normalizePublicAnalyticsPath('/id/berita/pengumuman-spmb/'), {
    locale: 'id',
    path: '/berita/pengumuman-spmb',
  });
  assert.equal(normalizePublicAnalyticsPath('/admin/users'), null);
  assert.equal(normalizePublicAnalyticsPath('/api/v1/health'), null);
  assert.equal(normalizePublicAnalyticsPath('/id/../../etc/passwd'), null);
});

test('Phase 8 & 9: Visitor Analytics, Maintenance Mode, Diagnostics, Transactional Restore & Deploy Suite', async () => {
  const tmpStorage = await fs.mkdtemp(path.join(os.tmpdir(), 'zenpro-p89-storage-'));
  const config = loadConfig({
    nodeEnv: 'test',
    databaseUrl: '',
    pgliteDataDir: 'memory://',
    bcryptCost: 6,
    allowFirstRunSetup: true,
    storageLocalRoot: tmpStorage,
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
    // 1. Bootstrap Super Admin
    const setupRes = await fetch(`${baseUrl}/api/v1/auth/bootstrap`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Super Admin P89',
        email: 'admin89@smkalihsankrian.test',
        password: 'AdminPassword#2026!',
      }),
    });
    assert.equal(setupRes.status, 201);
    const adminCookie = extractCookie(setupRes.headers.get('set-cookie'));
    const adminBody = (await setupRes.json()) as { csrfToken: string };
    const adminHeaders = {
      Cookie: adminCookie,
      'X-CSRF-Token': adminBody.csrfToken,
    };

    // Create EDITOR user for RBAC enforcement verification
    const editorCreate = await fetch(`${baseUrl}/api/v1/admin/users`, {
      method: 'POST',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Editor Sekolah',
        email: 'editor89@smkalihsankrian.test',
        password: 'StaffPassword#2026!',
        roles: ['EDITOR'],
      }),
    });
    assert.equal(editorCreate.status, 201);
    const editorLogin = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'editor89@smkalihsankrian.test',
        password: 'StaffPassword#2026!',
      }),
    });
    assert.equal(editorLogin.status, 200);
    const editorCookie = extractCookie(editorLogin.headers.get('set-cookie'));
    const editorJson = (await editorLogin.json()) as { csrfToken: string };
    const editorHeaders = {
      Cookie: editorCookie,
      'X-CSRF-Token': editorJson.csrfToken,
    };

    // 2. Public Zero-PII Pageview Analytics
    for (const payload of [
      { path: '/id/', locale: 'id' },
      { path: '/id/', locale: 'id' },
      { path: '/en/profil', locale: 'en' },
    ]) {
      const pvRes = await fetch(`${baseUrl}/api/v1/public/pageview`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      assert.equal(pvRes.status, 202);
    }

    const rejectedPv = await fetch(`${baseUrl}/api/v1/public/pageview`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: '/admin/secret', locale: 'id' }),
    });
    assert.ok(rejectedPv.status === 400 || rejectedPv.status === 202);

    const overviewRes = await fetch(`${baseUrl}/api/v1/admin/overview`, { headers: adminHeaders });
    assert.equal(overviewRes.status, 200);
    const overview = (await overviewRes.json()) as {
      maintenanceMode: boolean;
      analytics: { todayViews: number; totalViews: number; idViews: number; enViews: number; topPaths: Array<{ path: string; views: number }> };
    };
    assert.equal(overview.maintenanceMode, false);
    assert.equal(overview.analytics.todayViews, 3);
    assert.equal(overview.analytics.totalViews, 3);
    assert.equal(overview.analytics.idViews, 2);
    assert.equal(overview.analytics.enViews, 1);
    assert.equal(overview.analytics.topPaths[0]?.path, '/');
    assert.equal(overview.analytics.topPaths[0]?.views, 2);

    // 3. Maintenance Mode RBAC + Public Identity reflection
    const deniedMaint = await fetch(`${baseUrl}/api/v1/admin/system/maintenance`, {
      method: 'PATCH',
      headers: { ...editorHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ maintenanceMode: true }),
    });
    assert.equal(deniedMaint.status, 403);

    const enableMaint = await fetch(`${baseUrl}/api/v1/admin/system/maintenance`, {
      method: 'PATCH',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ maintenanceMode: true }),
    });
    assert.equal(enableMaint.status, 200);

    const publicIdentityOn = (await (await fetch(`${baseUrl}/api/v1/public/identity`)).json()) as {
      website: { maintenanceMode: boolean };
    };
    assert.equal(publicIdentityOn.website.maintenanceMode, true);

    const disableMaint = await fetch(`${baseUrl}/api/v1/admin/system/maintenance`, {
      method: 'PATCH',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ maintenanceMode: false }),
    });
    assert.equal(disableMaint.status, 200);

    // 4. Diagnostics endpoint
    const diagRes = await fetch(`${baseUrl}/api/v1/admin/system/diagnostics`, { headers: adminHeaders });
    assert.equal(diagRes.status, 200);
    const diag = (await diagRes.json()) as {
      maintenanceMode: boolean;
      storage: { driver: string };
      analytics: { totalViews: number };
      deploymentChecks: Array<{ key: string; status: string }>;
    };
    assert.equal(diag.maintenanceMode, false);
    assert.equal(diag.storage.driver, 'local');
    assert.equal(diag.analytics.totalViews, 3);
    assert.ok(diag.deploymentChecks.length >= 6);

    // 5. Safe Transactional Restore (Export -> Tamper Reject -> Modify -> Dry-Run -> Apply -> Verify)
    const exportRes = await fetch(`${baseUrl}/api/v1/admin/system/backups/export`, {
      method: 'POST',
      headers: adminHeaders,
    });
    assert.equal(exportRes.status, 200);
    const snapshot = (await exportRes.json()) as {
      schemaVersion: string;
      exportedAt: string;
      school: { schoolName: string; npsn: string };
      data: Record<string, Array<Record<string, unknown>>>;
      checksumSha256: string;
    };

    // EDITOR cannot restore
    const editorRestore = await fetch(`${baseUrl}/api/v1/admin/system/backups/restore`, {
      method: 'POST',
      headers: { ...editorHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ snapshot, mode: 'DRY_RUN' }),
    });
    assert.equal(editorRestore.status, 403);

    // Tampered snapshot must be rejected
    const tampered = structuredClone(snapshot);
    tampered.school.schoolName = 'SMK TAMPERED';
    const tamperedRes = await fetch(`${baseUrl}/api/v1/admin/system/backups/restore`, {
      method: 'POST',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ snapshot: tampered, mode: 'APPLY' }),
    });
    assert.equal(tamperedRes.status, 400);

    // Modify identity tagline to simulate drift
    const origIdentityRes = await fetch(`${baseUrl}/api/v1/admin/school-identity`, {
      headers: adminHeaders,
    });
    assert.equal(origIdentityRes.status, 200);
    const origIdentity = (await origIdentityRes.json()) as {
      school: Record<string, unknown>;
      website: Record<string, unknown>;
    };
    const originalTaglineId = String(origIdentity.website.taglineId);

    const mutateRes = await fetch(`${baseUrl}/api/v1/admin/school-identity`, {
      method: 'PATCH',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        schoolName: origIdentity.school.schoolName,
        npsn: origIdentity.school.npsn,
        educationLevel: origIdentity.school.educationLevel,
        accreditation: origIdentity.school.accreditation,
        streetAddress: 'Jl. Sementara Uji Restore No. 99',
        district: origIdentity.school.district,
        city: origIdentity.school.city,
        province: origIdentity.school.province,
        country: origIdentity.school.country,
        postalCode: origIdentity.school.postalCode,
        phone: origIdentity.school.phone,
        email: origIdentity.school.email,
        websiteUrl: origIdentity.school.websiteUrl,
        defaultLocale: origIdentity.website.defaultLocale,
        siteTitleId: origIdentity.website.siteTitleId,
        siteTitleEn: origIdentity.website.siteTitleEn,
        taglineId: 'Tagline Sementara Sebelum Restore',
        taglineEn: origIdentity.website.taglineEn,
        metaDescriptionId: origIdentity.website.metaDescriptionId,
        metaDescriptionEn: origIdentity.website.metaDescriptionEn,
      }),
    });
    assert.equal(mutateRes.status, 200);

    // Dry-run must NOT overwrite current tagline
    const dryRunRes = await fetch(`${baseUrl}/api/v1/admin/system/backups/restore`, {
      method: 'POST',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ snapshot, mode: 'DRY_RUN' }),
    });
    assert.equal(dryRunRes.status, 200);
    const dryRunJson = (await dryRunRes.json()) as { applied: boolean; mode: string };
    assert.equal(dryRunJson.mode, 'DRY_RUN');
    assert.equal(dryRunJson.applied, false);

    const afterDryRun = (await (await fetch(`${baseUrl}/api/v1/public/identity`)).json()) as {
      website: { taglineId: string };
    };
    assert.equal(afterDryRun.website.taglineId, 'Tagline Sementara Sebelum Restore');

    // Apply restore atomically
    const applyRes = await fetch(`${baseUrl}/api/v1/admin/system/backups/restore`, {
      method: 'POST',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ snapshot, mode: 'APPLY' }),
    });
    assert.equal(applyRes.status, 200);
    const applyJson = (await applyRes.json()) as { applied: boolean; mode: string };
    assert.equal(applyJson.mode, 'APPLY');
    assert.equal(applyJson.applied, true);

    // Verify tagline restored AND admin session/user preserved
    const afterApply = (await (await fetch(`${baseUrl}/api/v1/public/identity`)).json()) as {
      website: { taglineId: string };
    };
    assert.equal(afterApply.website.taglineId, originalTaglineId);

    const meStillWorks = await fetch(`${baseUrl}/api/v1/auth/me`, { headers: adminHeaders });
    assert.equal(meStillWorks.status, 200);

    // 6. Verify Phase 9 deployment suite files exist on disk
    const requiredFiles = [
      'deploy/Dockerfile',
      'deploy/Caddyfile',
      'deploy/zenpro-school.service',
      'deploy/cloudflared-config.example.yml',
      'deploy/scripts/backup-postgres.sh',
      'deploy/scripts/restore-postgres.sh',
      'docs/PHASE8_9_OPERATIONS_AND_DEPLOYMENT.md',
    ];
    for (const rel of requiredFiles) {
      const stat = await fs.stat(path.resolve(process.cwd(), rel));
      assert.ok(stat.size > 50, `Expected non-empty deployment artifact: ${rel}`);
    }
  } finally {
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await db.close();
    await fs.rm(tmpStorage, { recursive: true, force: true });
  }
});
