import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createDefaultProps } from '../shared/builderSchema';
import { createApiApp } from './app';
import { loadConfig } from './config/env';
import { createDbClient } from './db/client';
import { runMigrations } from './db/migrator';
import { seedDatabase } from './db/seed';

function extractCookie(setCookieHeader: string | null): string {
  assert.ok(setCookieHeader, 'Expected Set-Cookie header');
  return setCookieHeader.split(';')[0];
}

async function loginAs(
  baseUrl: string,
  email: string,
  password: string
): Promise<{ cookie: string; csrfToken: string; headers: Record<string, string>; userId: string }> {
  const res = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(res.status, 200, `Login failed for ${email}`);
  const cookie = extractCookie(res.headers.get('set-cookie'));
  const body = (await res.json()) as { csrfToken: string; user: { id: string } };
  return {
    cookie,
    csrfToken: body.csrfToken,
    headers: { Cookie: cookie, 'X-CSRF-Token': body.csrfToken },
    userId: body.user.id,
  };
}

test('Phase 10.2A: Additive migration preserves existing Phase 1-10.1A school data cleanly', async () => {
  const tmpStorage = await fs.mkdtemp(path.join(os.tmpdir(), 'zenpro-p102a-mig-'));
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

  try {
    // Run migrations & seed, customize school data, then re-run migrations (idempotent additive check)
    await runMigrations(db, migrationsDir);
    await seedDatabase(db, config);

    await db.query(
      "UPDATE school_settings SET school_name = 'SMK AL IHSAN KRIAN LEGACY CHECK' WHERE npsn = '69990338'"
    );

    const appliedSecondPass = await runMigrations(db, migrationsDir);
    assert.equal(appliedSecondPass.applied.length, 0, 'All migrations should already be recorded');

    const schoolCheck = await db.query<{ school_name: string }>(
      "SELECT school_name FROM school_settings WHERE npsn = '69990338'"
    );
    assert.equal(schoolCheck.rows[0]?.school_name, 'SMK AL IHSAN KRIAN LEGACY CHECK');

    // Verify new tables exist and start empty
    const vCount = await db.query<{ c: string }>('SELECT COUNT(*)::text AS c FROM multimedia_videos');
    const sCount = await db.query<{ c: string }>('SELECT COUNT(*)::text AS c FROM social_media_posts');
    assert.equal(Number(vCount.rows[0].c), 0);
    assert.equal(Number(sCount.rows[0].c), 0);
  } finally {
    await db.close();
    await fs.rm(tmpStorage, { recursive: true, force: true });
  }
});

test('Phase 10.2A: YouTube Manager, Social Media Preview, Collaborative RBAC, Dynamic Role Permissions, CSP & Visual Builder', async () => {
  const tmpStorage = await fs.mkdtemp(path.join(os.tmpdir(), 'zenpro-p102a-full-'));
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
    // 1. Bootstrap SUPER_ADMIN
    const bootRes = await fetch(`${baseUrl}/api/v1/auth/bootstrap`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Super Admin Sekolah',
        email: 'super@sekolah.test',
        password: 'SuperAdmin#2026Strong!',
      }),
    });
    assert.equal(bootRes.status, 201);
    const superCookie = extractCookie(bootRes.headers.get('set-cookie'));
    const bootBody = (await bootRes.json()) as { csrfToken: string };
    const superHeaders = { Cookie: superCookie, 'X-CSRF-Token': bootBody.csrfToken };

    // Verify CSP header includes official embed frame allowlist
    const cspHeader = bootRes.headers.get('content-security-policy') || '';
    assert.ok(cspHeader.includes('https://www.youtube-nocookie.com'), 'CSP should allow youtube-nocookie.com');
    assert.ok(cspHeader.includes('https://www.instagram.com'), 'CSP should allow instagram.com');
    assert.ok(cspHeader.includes('https://www.tiktok.com'), 'CSP should allow tiktok.com');

    // 2. Create collaborative users: Content Manager (EDITOR), Teacher 1 (CONTRIBUTOR), Teacher 2 (CONTRIBUTOR)
    const createUsers = [
      { fullName: 'Pengelola Konten', email: 'editor@sekolah.test', password: 'Editor#2026Strong!', roles: ['EDITOR'] },
      { fullName: 'Guru Dokumentasi 1', email: 'guru1@sekolah.test', password: 'Guru1#2026Strong!', roles: ['CONTRIBUTOR'] },
      { fullName: 'Guru Dokumentasi 2', email: 'guru2@sekolah.test', password: 'Guru2#2026Strong!', roles: ['CONTRIBUTOR'] },
    ];
    for (const u of createUsers) {
      const r = await fetch(`${baseUrl}/api/v1/admin/users`, {
        method: 'POST',
        headers: { ...superHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify(u),
      });
      assert.equal(r.status, 201, `Failed creating ${u.email}`);
    }

    const editor = await loginAs(baseUrl, 'editor@sekolah.test', 'Editor#2026Strong!');
    const guru1 = await loginAs(baseUrl, 'guru1@sekolah.test', 'Guru1#2026Strong!');
    const guru2 = await loginAs(baseUrl, 'guru2@sekolah.test', 'Guru2#2026Strong!');

    // 3. Guru 1 CANNOT access school settings or users
    const guruSettingsRes = await fetch(`${baseUrl}/api/v1/admin/school-identity`, {
      headers: guru1.headers,
    });
    assert.equal(guruSettingsRes.status, 403);

    // 4. Guru 1 previews valid YouTube URL (skipNetwork for deterministic test) & rejects malicious URL
    const ytPreviewOk = await fetch(`${baseUrl}/api/v1/admin/multimedia/videos/preview`, {
      method: 'POST',
      headers: { ...guru1.headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: 'https://youtu.be/dQw4w9WgXcQ', skipNetwork: true }),
    });
    assert.equal(ytPreviewOk.status, 200);
    const ytPreviewData = (await ytPreviewOk.json()) as { videoId: string; embedUrl: string };
    assert.equal(ytPreviewData.videoId, 'dQw4w9WgXcQ');
    assert.ok(ytPreviewData.embedUrl.startsWith('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'));

    const ytPreviewBad = await fetch(`${baseUrl}/api/v1/admin/multimedia/videos/preview`, {
      method: 'POST',
      headers: { ...guru1.headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: 'https://evil-site.test/watch?v=dQw4w9WgXcQ', skipNetwork: true }),
    });
    assert.equal(ytPreviewBad.status, 400);

    // 5. Guru 1 CANNOT publish directly (403)
    const guruDirectPub = await fetch(`${baseUrl}/api/v1/admin/multimedia/videos`, {
      method: 'POST',
      headers: { ...guru1.headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        youtubeUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        title: 'Video Praktik Bengkel',
        description: 'Dokumentasi pembelajaran.',
        category: 'Pembelajaran & Praktik',
        submitAction: 'PUBLISHED',
      }),
    });
    assert.equal(guruDirectPub.status, 403);

    // 6. Guru 1 saves DRAFT, edits own draft, then submits for review
    const guruDraftRes = await fetch(`${baseUrl}/api/v1/admin/multimedia/videos`, {
      method: 'POST',
      headers: { ...guru1.headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        youtubeUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        title: 'Draft Video Praktik TKJ',
        description: 'Dokumentasi lab jaringan.',
        category: 'Pembelajaran & Praktik',
        submitAction: 'DRAFT',
      }),
    });
    assert.equal(guruDraftRes.status, 201);
    const guruVideo = (await guruDraftRes.json()) as { id: string; status: string };
    assert.equal(guruVideo.status, 'DRAFT');

    // Public endpoints MUST NOT leak DRAFT video
    const pubVideosBefore = await fetch(`${baseUrl}/api/v1/public/multimedia/videos`);
    const pubVideosBeforeData = (await pubVideosBefore.json()) as { items: Array<{ id: string }> };
    assert.equal(pubVideosBeforeData.items.length, 0);

    // Guru 2 CANNOT edit or delete Guru 1's video (403)
    const guru2Edit = await fetch(`${baseUrl}/api/v1/admin/multimedia/videos/${guruVideo.id}`, {
      method: 'PATCH',
      headers: { ...guru2.headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Coba Bajak Judul' }),
    });
    assert.equal(guru2Edit.status, 403);

    const guru2Delete = await fetch(`${baseUrl}/api/v1/admin/multimedia/videos/${guruVideo.id}`, {
      method: 'DELETE',
      headers: guru2.headers,
    });
    assert.equal(guru2Delete.status, 403);

    // Guru 1 edits own draft & submits for review
    const guru1Edit = await fetch(`${baseUrl}/api/v1/admin/multimedia/videos/${guruVideo.id}`, {
      method: 'PATCH',
      headers: { ...guru1.headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Video Praktik Jaringan Komputer 2026' }),
    });
    assert.equal(guru1Edit.status, 200);

    const guru1Submit = await fetch(`${baseUrl}/api/v1/admin/multimedia/videos/${guruVideo.id}/submit`, {
      method: 'POST',
      headers: guru1.headers,
    });
    assert.equal(guru1Submit.status, 200);
    const submittedVideo = (await guru1Submit.json()) as { status: string };
    assert.equal(submittedVideo.status, 'PENDING_REVIEW');

    // Guru 1 CANNOT review/approve own submission (403)
    const guru1Approve = await fetch(`${baseUrl}/api/v1/admin/multimedia/videos/${guruVideo.id}/review`, {
      method: 'POST',
      headers: { ...guru1.headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision: 'APPROVE_PUBLISH' }),
    });
    assert.equal(guru1Approve.status, 403);

    // 7. Editor rejects with reason -> Guru 1 revises & resubmits -> Editor approves & publishes
    const editorReject = await fetch(`${baseUrl}/api/v1/admin/multimedia/videos/${guruVideo.id}/review`, {
      method: 'POST',
      headers: { ...editor.headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        decision: 'REJECT',
        rejectionReason: 'Mohon tambahkan nama kelas pada deskripsi video.',
      }),
    });
    assert.equal(editorReject.status, 200);
    const rejectedVideo = (await editorReject.json()) as { status: string; rejectionReason: string };
    assert.equal(rejectedVideo.status, 'REJECTED');
    assert.ok(rejectedVideo.rejectionReason.includes('nama kelas'));

    // Guru 1 revises rejected video -> status resets to DRAFT -> resubmits
    const guruRevise = await fetch(`${baseUrl}/api/v1/admin/multimedia/videos/${guruVideo.id}`, {
      method: 'PATCH',
      headers: { ...guru1.headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ description: 'Dokumentasi praktik kelas XI TKJ.' }),
    });
    assert.equal(guruRevise.status, 200);
    assert.equal(((await guruRevise.json()) as { status: string }).status, 'DRAFT');

    await fetch(`${baseUrl}/api/v1/admin/multimedia/videos/${guruVideo.id}/submit`, {
      method: 'POST',
      headers: guru1.headers,
    });

    const editorApprove = await fetch(`${baseUrl}/api/v1/admin/multimedia/videos/${guruVideo.id}/review`, {
      method: 'POST',
      headers: { ...editor.headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision: 'APPROVE_PUBLISH' }),
    });
    assert.equal(editorApprove.status, 200);
    const publishedVideo = (await editorApprove.json()) as { status: string; publishedAt: string | null };
    assert.equal(publishedVideo.status, 'PUBLISHED');
    assert.ok(publishedVideo.publishedAt);

    // Guru 1 CANNOT edit or delete an already-PUBLISHED video (403)
    const guruEditPublished = await fetch(`${baseUrl}/api/v1/admin/multimedia/videos/${guruVideo.id}`, {
      method: 'PATCH',
      headers: { ...guru1.headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Ubah Setelah Terbit' }),
    });
    assert.equal(guruEditPublished.status, 403);

    const guruDeletePublished = await fetch(`${baseUrl}/api/v1/admin/multimedia/videos/${guruVideo.id}`, {
      method: 'DELETE',
      headers: guru1.headers,
    });
    assert.equal(guruDeletePublished.status, 403);

    // Editor can mark video as featured and reorder
    const editorFeature = await fetch(`${baseUrl}/api/v1/admin/multimedia/videos/${guruVideo.id}`, {
      method: 'PATCH',
      headers: { ...editor.headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ isFeatured: true, displayOrder: 1 }),
    });
    assert.equal(editorFeature.status, 200);

    // 8. Social Media Posts (Instagram, Facebook fallback, TikTok, X)
    const igPreview = await fetch(`${baseUrl}/api/v1/admin/multimedia/social/preview`, {
      method: 'POST',
      headers: { ...guru1.headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: 'https://www.instagram.com/p/C8aBcDeFgHi/', skipNetwork: true }),
    });
    assert.equal(igPreview.status, 200);
    const igPreviewData = (await igPreview.json()) as { platform: string; embedUrl: string };
    assert.equal(igPreviewData.platform, 'INSTAGRAM');
    assert.ok(igPreviewData.embedUrl.includes('instagram.com/p/C8aBcDeFgHi/embed'));

    const socialDraftRes = await fetch(`${baseUrl}/api/v1/admin/multimedia/social`, {
      method: 'POST',
      headers: { ...guru1.headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        originalUrl: 'https://www.instagram.com/p/C8aBcDeFgHi/',
        title: 'Prestasi LKS Kabupaten Sidoarjo',
        caption: 'Tim siswa berhasil meraih juara pertama bidang jaringan.',
        category: 'Prestasi',
        submitAction: 'PENDING_REVIEW',
      }),
    });
    assert.equal(socialDraftRes.status, 201);
    const igPost = (await socialDraftRes.json()) as { id: string; status: string };
    assert.equal(igPost.status, 'PENDING_REVIEW');

    // Editor approves Instagram post & directly publishes a Facebook fallback post
    const igApproveRes = await fetch(`${baseUrl}/api/v1/admin/multimedia/social/${igPost.id}/review`, {
      method: 'POST',
      headers: { ...editor.headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision: 'APPROVE_PUBLISH' }),
    });
    assert.equal(igApproveRes.status, 200);

    const fbFallbackRes = await fetch(`${baseUrl}/api/v1/admin/multimedia/social`, {
      method: 'POST',
      headers: { ...editor.headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        originalUrl: 'https://fb.watch/abc123XYZ/',
        title: 'Liputan Kegiatan Upacara Bendera',
        caption: 'Tautan singkat video kegiatan upacara.',
        category: 'Aktivitas Sekolah',
        submitAction: 'PUBLISHED',
        embedAvailable: false,
      }),
    });
    assert.equal(fbFallbackRes.status, 201);
    const fbPost = (await fbFallbackRes.json()) as { id: string; embedAvailable: boolean; status: string };
    assert.equal(fbPost.status, 'PUBLISHED');
    assert.equal(fbPost.embedAvailable, false);

    // 9. Public endpoints & Public CMS bundle expose ONLY published & visible multimedia items
    const cmsRes = await fetch(`${baseUrl}/api/v1/public/cms?locale=id`);
    assert.equal(cmsRes.status, 200);
    const cmsData = (await cmsRes.json()) as {
      videos: Array<{ id: string; embedUrl: string }>;
      socialPosts: Array<{ id: string; platform: string; embedAvailable: boolean }>;
    };
    assert.equal(cmsData.videos.length, 1);
    assert.equal(cmsData.videos[0].id, guruVideo.id);
    assert.ok(cmsData.videos[0].embedUrl.includes('youtube-nocookie.com'));
    assert.equal(cmsData.socialPosts.length, 2);

    // 10. Visual Website Builder accepts all 4 new multimedia blocks cleanly
    const pageCreateRes = await fetch(`${baseUrl}/api/v1/admin/pages`, {
      method: 'POST',
      headers: { ...superHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        slug: 'galeri-multimedia-test',
        templateCode: 'BLANK',
        titleId: 'Galeri Multimedia Sekolah',
        titleEn: 'School Multimedia Gallery',
      }),
    });
    assert.equal(pageCreateRes.status, 201);
    const createdPage = (await pageCreateRes.json()) as { item?: { id: string } };
    const createdPageId = createdPage.item?.id;
    assert.ok(createdPageId, 'Expected created page ID');

    const sectionsUpdate = await fetch(`${baseUrl}/api/v1/admin/pages/${createdPageId}/builder`, {
      method: 'PUT',
      headers: { ...superHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        titleId: 'Galeri Multimedia Sekolah',
        titleEn: 'School Multimedia Gallery',
        sections: [
          {
            id: 'blk-yt-feat',
            blockType: 'youtube_featured_video',
            isVisible: true,
            props: { ...createDefaultProps('youtube_featured_video'), videoIdRef: guruVideo.id },
          },
          {
            id: 'blk-yt-gal',
            blockType: 'youtube_video_gallery',
            isVisible: true,
            props: { ...createDefaultProps('youtube_video_gallery'), layout: 'carousel', limit: 4 },
          },
          {
            id: 'blk-soc-show',
            blockType: 'social_media_showcase',
            isVisible: true,
            props: { ...createDefaultProps('social_media_showcase'), platformFilter: 'ALL', limit: 6 },
          },
          {
            id: 'blk-soc-feat',
            blockType: 'social_media_featured_post',
            isVisible: true,
            props: { ...createDefaultProps('social_media_featured_post'), postIdRef: igPost.id },
          },
        ],
      }),
    });
    assert.equal(sectionsUpdate.status, 200);

    // 11. Dynamic Role Permission Management via PATCH /api/v1/admin/roles/:id/permissions
    const rolesRes = await fetch(`${baseUrl}/api/v1/admin/roles`, { headers: superHeaders });
    assert.equal(rolesRes.status, 200);
    const rolesData = (await rolesRes.json()) as {
      items: Array<{ id: string; code: string; permissions: Array<{ code: string }> }>;
      allPermissions: Array<{ code: string }>;
    };
    assert.ok(rolesData.allPermissions.some((p) => p.code === 'multimedia.publish'));
    const superRole = rolesData.items.find((r) => r.code === 'SUPER_ADMIN')!;
    const contribRole = rolesData.items.find((r) => r.code === 'CONTRIBUTOR')!;

    // Cannot modify SUPER_ADMIN role permissions (400 PROTECTED_ROLE)
    const mutateSuper = await fetch(`${baseUrl}/api/v1/admin/roles/${superRole.id}/permissions`, {
      method: 'PATCH',
      headers: { ...superHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ permissionCodes: ['dashboard.view'] }),
    });
    assert.equal(mutateSuper.status, 400);
    const mutateSuperBody = (await mutateSuper.json()) as { error?: { code?: string } };
    assert.equal(mutateSuperBody.error?.code, 'PROTECTED_ROLE');

    // Grant multimedia.publish to CONTRIBUTOR dynamically -> verify Guru 1 can now direct-publish!
    const contribCodes = contribRole.permissions.map((p) => p.code);
    const grantRes = await fetch(`${baseUrl}/api/v1/admin/roles/${contribRole.id}/permissions`, {
      method: 'PATCH',
      headers: { ...superHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ permissionCodes: [...contribCodes, 'multimedia.publish'] }),
    });
    assert.equal(grantRes.status, 200);

    const guruNowPubRes = await fetch(`${baseUrl}/api/v1/admin/multimedia/videos`, {
      method: 'POST',
      headers: { ...guru1.headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        youtubeUrl: 'https://www.youtube.com/shorts/abcDEF123_-',
        title: 'Short Kegiatan Pramuka Terbit Langsung',
        description: 'Diizinkan setelah hak akses diperbarui oleh admin.',
        category: 'Ekstrakurikuler',
        submitAction: 'PUBLISHED',
      }),
    });
    assert.equal(guruNowPubRes.status, 201);
    const guruNowPub = (await guruNowPubRes.json()) as { status: string };
    assert.equal(guruNowPub.status, 'PUBLISHED');

    // 12. Audit logs recorded multimedia actions
    const auditRes = await db.query<{ c: string }>(
      "SELECT COUNT(*)::text AS c FROM audit_logs WHERE action LIKE 'multimedia.%' OR action = 'roles.permissions.update'"
    );
    assert.ok(Number(auditRes.rows[0].c) >= 5, 'Expected multimedia and role permission audit log entries');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await db.close();
    await fs.rm(tmpStorage, { recursive: true, force: true });
  }
});
