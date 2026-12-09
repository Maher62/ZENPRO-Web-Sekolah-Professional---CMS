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

function extractCookie(setCookieHeader: string | null): string {
  assert.ok(setCookieHeader, 'Expected Set-Cookie header');
  return setCookieHeader.split(';')[0];
}

test('Phase 10: Self-Service Password Security, Multi-Session Revocation, Bilingual Translation Audit & Final Release Artifacts', async () => {
  const tmpStorage = await fs.mkdtemp(path.join(os.tmpdir(), 'zenpro-p10-storage-'));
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
    // 1. Verify public identity reports Phase 10 v1.0
    const identityRes = await fetch(`${baseUrl}/api/v1/public/identity`);
    assert.equal(identityRes.status, 200);
    const identityJson = (await identityRes.json()) as { phase: { current: number } };
    assert.equal(identityJson.phase.current, 10);

    // 2. Bootstrap Super Admin (Session A)
    const setupRes = await fetch(`${baseUrl}/api/v1/auth/bootstrap`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Super Admin P10',
        email: 'admin10@smkalihsankrian.test',
        password: 'InitialPassword#2026!',
      }),
    });
    assert.equal(setupRes.status, 201);
    const cookieA = extractCookie(setupRes.headers.get('set-cookie'));
    const bodyA = (await setupRes.json()) as { csrfToken: string };
    const headersA = { Cookie: cookieA, 'X-CSRF-Token': bodyA.csrfToken };

    // Login again to create a second concurrent session (Session B)
    const loginB = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'admin10@smkalihsankrian.test',
        password: 'InitialPassword#2026!',
      }),
    });
    assert.equal(loginB.status, 200);
    const cookieB = extractCookie(loginB.headers.get('set-cookie'));
    const bodyB = (await loginB.json()) as { csrfToken: string };
    const headersB = { Cookie: cookieB, 'X-CSRF-Token': bodyB.csrfToken };

    // 3. Revoke other sessions from Session A -> Session B becomes 401, Session A stays 200
    const revokeOthersRes = await fetch(`${baseUrl}/api/v1/auth/logout-other-sessions`, {
      method: 'POST',
      headers: headersA,
    });
    assert.equal(revokeOthersRes.status, 200);
    const revokeOthersJson = (await revokeOthersRes.json()) as { revokedCount: number };
    assert.equal(revokeOthersJson.revokedCount, 1);

    assert.equal((await fetch(`${baseUrl}/api/v1/auth/me`, { headers: headersA })).status, 200);
    assert.equal((await fetch(`${baseUrl}/api/v1/auth/me`, { headers: headersB })).status, 401);

    // 4. Self-service password change validation & audit safety
    // Wrong current password rejected
    const wrongCurrent = await fetch(`${baseUrl}/api/v1/auth/change-password`, {
      method: 'POST',
      headers: { ...headersA, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        currentPassword: 'WrongPassword#2026!',
        newPassword: 'UpdatedPassword#2026!',
      }),
    });
    assert.equal(wrongCurrent.status, 400);

    // Weak new password rejected
    const weakNew = await fetch(`${baseUrl}/api/v1/auth/change-password`, {
      method: 'POST',
      headers: { ...headersA, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        currentPassword: 'InitialPassword#2026!',
        newPassword: 'weakpassword',
      }),
    });
    assert.equal(weakNew.status, 400);

    // Valid password change succeeds
    const validChange = await fetch(`${baseUrl}/api/v1/auth/change-password`, {
      method: 'POST',
      headers: { ...headersA, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        currentPassword: 'InitialPassword#2026!',
        newPassword: 'UpdatedPassword#2026!',
        revokeOtherSessions: true,
      }),
    });
    assert.equal(validChange.status, 200);

    // Old password now rejected; new password succeeds
    const oldPwLogin = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'admin10@smkalihsankrian.test',
        password: 'InitialPassword#2026!',
      }),
    });
    assert.equal(oldPwLogin.status, 401);

    const newPwLogin = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'admin10@smkalihsankrian.test',
        password: 'UpdatedPassword#2026!',
      }),
    });
    assert.equal(newPwLogin.status, 200);

    // Ensure audit log recorded password change with zero plaintext leakage
    const auditRes = await db.query<{ action: string; metadata: unknown }>(
      `SELECT action, metadata FROM audit_logs WHERE action = 'auth.password.change'`
    );
    assert.equal(auditRes.rows.length, 1);
    assert.ok(!JSON.stringify(auditRes.rows[0].metadata).includes('UpdatedPassword#2026!'));

    // 5. Bilingual Translation Completeness Audit
    // Create an Indonesian-only post (no EN translation yet)
    const createPostRes = await fetch(`${baseUrl}/api/v1/admin/posts`, {
      method: 'POST',
      headers: { ...headersA, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        postType: 'NEWS',
        slug: 'berita-uji-terjemahan-p10',
        translations: {
          id: {
            title: 'Berita Uji Audit Terjemahan',
            excerpt: 'Ringkasan berita sekolah dalam Bahasa Indonesia.',
            paragraphs: ['Paragraf resmi kegiatan sekolah untuk verifikasi audit bilingual.'],
            translationStatus: 'PUBLISHED',
          },
        },
      }),
    });
    assert.equal(createPostRes.status, 201);
    const createdPostBody = (await createPostRes.json()) as { id?: string; item?: { id: string } };
    const createdPostId = createdPostBody.item?.id ?? createdPostBody.id;
    assert.ok(createdPostId, 'Expected created post id');

    const auditBeforeRes = await fetch(`${baseUrl}/api/v1/admin/system/translation-audit`, {
      headers: headersA,
    });
    assert.equal(auditBeforeRes.status, 200);
    const auditBefore = (await auditBeforeRes.json()) as {
      modules: Array<{ key: string; totalItems: number; englishReadyCount: number; missingOrDraftCount: number }>;
      incompleteItems: Array<{ id: string; englishStatus: string }>;
    };
    const postsModBefore = auditBefore.modules.find((m) => m.key === 'posts');
    assert.ok(postsModBefore);
    assert.equal(postsModBefore.totalItems, 1);
    assert.equal(postsModBefore.englishReadyCount, 0);
    assert.equal(postsModBefore.missingOrDraftCount, 1);
    assert.ok(auditBefore.incompleteItems.some((item) => item.id === createdPostId && item.englishStatus === 'MISSING'));

    // Add published EN translation and confirm coverage reaches 100% for posts
    const updatePostRes = await fetch(`${baseUrl}/api/v1/admin/posts/${createdPostId}`, {
      method: 'PATCH',
      headers: { ...headersA, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        translations: {
          id: {
            title: 'Berita Uji Audit Terjemahan',
            excerpt: 'Ringkasan berita sekolah dalam Bahasa Indonesia.',
            paragraphs: ['Paragraf resmi kegiatan sekolah untuk verifikasi audit bilingual.'],
            translationStatus: 'PUBLISHED',
          },
          en: {
            title: 'Translation Audit Verification News',
            excerpt: 'Official school news summary in English.',
            paragraphs: ['Official school activity paragraph for bilingual audit verification.'],
            translationStatus: 'PUBLISHED',
          },
        },
      }),
    });
    assert.equal(updatePostRes.status, 200);

    const auditAfter = (await (
      await fetch(`${baseUrl}/api/v1/admin/system/translation-audit`, { headers: headersA })
    ).json()) as {
      modules: Array<{ key: string; totalItems: number; englishReadyCount: number; coveragePercent: number }>;
      incompleteItems: Array<{ id: string }>;
    };
    const postsModAfter = auditAfter.modules.find((m) => m.key === 'posts');
    assert.ok(postsModAfter);
    assert.equal(postsModAfter.englishReadyCount, 1);
    assert.equal(postsModAfter.coveragePercent, 100);
    assert.ok(!auditAfter.incompleteItems.some((item) => item.id === createdPostId));

    // 6. Verify Phase 10 release artifacts exist
    for (const rel of [
      'deploy/scripts/verify-production.sh',
      'docs/PHASE10_FINAL_RELEASE_AND_HANDOVER.md',
    ]) {
      const st = await fs.stat(path.resolve(process.cwd(), rel));
      assert.ok(st.size > 100, `Expected non-empty Phase 10 artifact: ${rel}`);
    }
  } finally {
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await db.close();
    await fs.rm(tmpStorage, { recursive: true, force: true });
  }
});
