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

const VALID_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
  0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89, 0x00, 0x00, 0x00,
  0x0a, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49,
  0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
]);
const VALID_PDF = Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF', 'ascii');

function extractCookie(setCookieHeader: string | null): string {
  assert.ok(setCookieHeader, 'Expected Set-Cookie header');
  return setCookieHeader.split(';')[0];
}

test('Phase 2 CMS Core & Phase 3 Visual Website Builder end-to-end integration', async () => {
  const tmpStorage = await fs.mkdtemp(path.join(os.tmpdir(), 'zenpro-p23-storage-'));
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
        fullName: 'Super Admin Test',
        email: 'admin@smkalihsankrian.test',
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

    // Create a CONTRIBUTOR user to verify approval RBAC enforcement
    const createContrib = await fetch(`${baseUrl}/api/v1/admin/users`, {
      method: 'POST',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Guru Kontributor',
        email: 'contrib@smkalihsankrian.test',
        password: 'ContribPassword#2026!',
        roles: ['CONTRIBUTOR'],
      }),
    });
    assert.equal(createContrib.status, 201);

    const contribLogin = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'contrib@smkalihsankrian.test',
        password: 'ContribPassword#2026!',
      }),
    });
    assert.equal(contribLogin.status, 200);
    const contribCookie = extractCookie(contribLogin.headers.get('set-cookie'));
    const contribBody = (await contribLogin.json()) as { csrfToken: string };
    const contribHeaders = {
      Cookie: contribCookie,
      'X-CSRF-Token': contribBody.csrfToken,
    };

    // 2. PHASE 2 MEDIA LIBRARY: Upload valid PUBLIC PNG, PRIVATE PDF, reject spoofed HTML
    const pubFd = new FormData();
    pubFd.append('file', new Blob([VALID_PNG], { type: 'image/png' }), 'gedung.png');
    pubFd.append('visibility', 'PUBLIC');
    pubFd.append('altTextId', 'Gedung SMK Al Ihsan');
    const pubUpload = await fetch(`${baseUrl}/api/v1/admin/media/upload`, {
      method: 'POST',
      headers: adminHeaders,
      body: pubFd,
    });
    assert.equal(pubUpload.status, 201);
    const pubAsset = ((await pubUpload.json()) as { item: { id: string; publicUrl: string } }).item;
    assert.ok(pubAsset.publicUrl.includes(pubAsset.id));

    const servedPublic = await fetch(`${baseUrl}${pubAsset.publicUrl}`);
    assert.equal(servedPublic.status, 200);
    assert.equal(servedPublic.headers.get('x-content-type-options'), 'nosniff');

    const privFd = new FormData();
    privFd.append('file', new Blob([VALID_PDF], { type: 'application/pdf' }), 'rahasia.pdf');
    privFd.append('visibility', 'PRIVATE');
    const privUpload = await fetch(`${baseUrl}/api/v1/admin/media/upload`, {
      method: 'POST',
      headers: adminHeaders,
      body: privFd,
    });
    assert.equal(privUpload.status, 201);
    const privAsset = ((await privUpload.json()) as { item: { id: string; publicUrl: string | null } }).item;
    assert.equal(privAsset.publicUrl, null);

    // Private asset MUST NOT be accessible via public route
    const privPublicCheck = await fetch(`${baseUrl}/api/v1/media/public/${privAsset.id}`);
    assert.equal(privPublicCheck.status, 404);

    // Spoofed HTML file disguised as PNG MUST be rejected
    const badFd = new FormData();
    badFd.append('file', new Blob(['<script>alert(1)</script>'], { type: 'image/png' }), 'evil.png');
    const badUpload = await fetch(`${baseUrl}/api/v1/admin/media/upload`, {
      method: 'POST',
      headers: adminHeaders,
      body: badFd,
    });
    assert.equal(badUpload.status, 400);

    // 3. PHASE 2 POSTS & APPROVAL WORKFLOW
    // Contributor blocked from direct publish
    const blockedPublish = await fetch(`${baseUrl}/api/v1/admin/posts`, {
      method: 'POST',
      headers: { ...contribHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        postType: 'NEWS',
        status: 'PUBLISHED',
        translations: {
          id: {
            title: 'Upaya Publish Langsung Kontributor',
            excerpt: 'Harus ditolak',
            paragraphs: ['Paragraf uji'],
            translationStatus: 'PUBLISHED',
          },
        },
      }),
    });
    assert.equal(blockedPublish.status, 403);

    // Contributor saves DRAFT
    const draftRes = await fetch(`${baseUrl}/api/v1/admin/posts`, {
      method: 'POST',
      headers: { ...contribHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        postType: 'NEWS',
        slug: 'uji-kompetensi-2026',
        status: 'DRAFT',
        featuredMediaId: pubAsset.id,
        tags: ['akademik', 'smk'],
        translations: {
          id: {
            title: 'Pelaksanaan Uji Kompetensi 2026',
            excerpt: 'Ringkasan pelaksanaan UKK.',
            paragraphs: ['Siswa mengikuti uji kompetensi keahlian dengan tertib.'],
            translationStatus: 'DRAFT',
          },
          en: {
            title: '2026 Competency Exam Draft',
            excerpt: 'Unreviewed draft',
            paragraphs: ['Draft English translation not yet approved.'],
            translationStatus: 'DRAFT',
          },
        },
      }),
    });
    assert.equal(draftRes.status, 201);
    const post = ((await draftRes.json()) as { item: { id: string; slug: string } }).item;

    // Draft MUST NOT appear publicly
    const unpubPublic = await fetch(`${baseUrl}/api/v1/public/posts/${post.slug}`);
    assert.equal(unpubPublic.status, 404);

    // Contributor submits for review -> Admin approves & publishes (keeping EN as draft)
    const submitRes = await fetch(`${baseUrl}/api/v1/admin/posts/${post.id}/submit-review`, {
      method: 'POST',
      headers: contribHeaders,
    });
    assert.equal(submitRes.status, 200);

    const approveRes = await fetch(`${baseUrl}/api/v1/admin/posts/${post.id}/approve`, {
      method: 'POST',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        decision: 'APPROVED',
        notes: 'Konten terverifikasi',
        publishNow: true,
        publishEnTranslation: false,
      }),
    });
    assert.equal(approveRes.status, 200);

    // Verify public ID & EN Indonesian fallback
    const pubPostId = await fetch(`${baseUrl}/api/v1/public/posts/${post.slug}?locale=id`);
    assert.equal(pubPostId.status, 200);
    const pubPostIdJson = (await pubPostId.json()) as { item: { title: string; usedFallback: boolean } };
    assert.equal(pubPostIdJson.item.title, 'Pelaksanaan Uji Kompetensi 2026');
    assert.equal(pubPostIdJson.item.usedFallback, false);

    const pubPostEn = await fetch(`${baseUrl}/api/v1/public/posts/${post.slug}?locale=en`);
    assert.equal(pubPostEn.status, 200);
    const pubPostEnJson = (await pubPostEn.json()) as { item: { title: string; usedFallback: boolean } };
    assert.equal(pubPostEnJson.item.title, 'Pelaksanaan Uji Kompetensi 2026');
    assert.equal(pubPostEnJson.item.usedFallback, true);

    // 4. PHASE 2 SCHOOL PROFILE, STUDY PROGRAMS & NAVIGATION MENUS
    const progRes = await fetch(`${baseUrl}/api/v1/admin/school/study-programs`, {
      method: 'POST',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: 'TJKT',
        nameId: 'Teknik Jaringan Komputer dan Telekomunikasi',
        summaryId: 'Kompetensi jaringan komputer dan infrastruktur cloud.',
        descriptionId: 'Deskripsi lengkap kompetensi TJKT.',
        nameEn: 'Computer Network and Telecommunications Engineering',
        summaryEn: 'Networking and infrastructure competency.',
        descriptionEn: 'Full description.',
        isActive: true,
      }),
    });
    assert.equal(progRes.status, 201);

    const menusRes = await fetch(`${baseUrl}/api/v1/admin/menus`, { headers: adminHeaders });
    const menus = ((await menusRes.json()) as { items: Array<{ id: string; code: string }> }).items;
    const headerMenu = menus.find((m) => m.code === 'HEADER_MAIN')!;

    // Reject javascript: XSS in menu URL
    const badNav = await fetch(`${baseUrl}/api/v1/admin/menus/${headerMenu.id}/items`, {
      method: 'POST',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ labelId: 'XSS', slugPath: 'javascript:alert(1)' }),
    });
    assert.equal(badNav.status, 400);

    // 5. PHASE 3 VISUAL WEBSITE BUILDER: Create, Schema Validation, Publish, Revision & Restore
    const createPageRes = await fetch(`${baseUrl}/api/v1/admin/pages`, {
      method: 'POST',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        titleId: 'Profil Unggulan Sekolah',
        titleEn: 'Featured School Profile',
        slug: 'profil-unggulan',
        templateCode: 'SCHOOL_PROFILE',
        isHomepage: false,
      }),
    });
    assert.equal(createPageRes.status, 201);
    const page = ((await createPageRes.json()) as {
      item: { id: string; slug: string; sections: Array<{ id: string; blockType: string; isVisible: boolean; props: Record<string, unknown> }> };
    }).item;
    assert.ok(page.sections.length >= 4);

    // Unpublished builder page MUST return 404 publicly
    assert.equal((await fetch(`${baseUrl}/api/v1/public/pages/${page.slug}`)).status, 404);

    // Reject malicious javascript: URL inside Visual Builder block props
    const badBuilderSave = await fetch(`${baseUrl}/api/v1/admin/pages/${page.id}/builder`, {
      method: 'PUT',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        titleId: 'Profil Unggulan Sekolah',
        sections: [
          {
            id: 'bad-btn',
            blockType: 'button',
            isVisible: true,
            props: { ...createDefaultProps('button'), url: 'javascript:alert(1)' },
          },
        ],
      }),
    });
    assert.equal(badBuilderSave.status, 400);

    // Save valid layout v2 (with custom heading)
    const v2Sections = [
      {
        id: 'sec-h1',
        blockType: 'heading',
        isVisible: true,
        props: {
          level: 'h1',
          text: { id: 'Versi Dua Terverifikasi', en: 'Verified Version Two' },
          subtitle: { id: 'Disusun dengan Visual Builder', en: 'Built with Visual Builder' },
          align: 'left',
        },
      },
      {
        id: 'sec-prog',
        blockType: 'study_program_cards',
        isVisible: true,
        props: createDefaultProps('study_program_cards'),
      },
    ];
    const saveV2 = await fetch(`${baseUrl}/api/v1/admin/pages/${page.id}/builder`, {
      method: 'PUT',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        titleId: 'Profil Unggulan Sekolah',
        titleEn: 'Featured School Profile',
        translationStatusEn: 'PUBLISHED',
        note: 'Save v2 clean layout',
        sections: v2Sections,
      }),
    });
    assert.equal(saveV2.status, 200);

    // Publish page & verify public endpoint
    const pubPageRes = await fetch(`${baseUrl}/api/v1/admin/pages/${page.id}/publish`, {
      method: 'POST',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ publishEnTranslation: true }),
    });
    assert.equal(pubPageRes.status, 200);

    const publicPage = await fetch(`${baseUrl}/api/v1/public/pages/${page.slug}?locale=en`);
    assert.equal(publicPage.status, 200);
    const publicPageJson = (await publicPage.json()) as {
      item: { title: string; sections: Array<{ blockType: string }> };
    };
    assert.equal(publicPageJson.item.title, 'Featured School Profile');
    assert.equal(publicPageJson.item.sections.length, 2);

    // Save v3 (1 block) then restore v2 (2 blocks)
    const saveV3 = await fetch(`${baseUrl}/api/v1/admin/pages/${page.id}/builder`, {
      method: 'PUT',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        titleId: 'Profil Unggulan Sekolah',
        note: 'Temporary v3 single block',
        sections: [v2Sections[0]],
      }),
    });
    assert.equal(saveV3.status, 200);

    const revListRes = await fetch(`${baseUrl}/api/v1/admin/pages/${page.id}/revisions`, {
      headers: adminHeaders,
    });
    assert.equal(revListRes.status, 200);
    const revs = ((await revListRes.json()) as {
      items: Array<{ id: string; versionNumber: number; blocksCount: number }>;
    }).items;
    const revV2 = revs.find((r) => r.versionNumber === 2)!;
    assert.ok(revV2);

    const restoreRes = await fetch(
      `${baseUrl}/api/v1/admin/pages/${page.id}/revisions/${revV2.id}/restore`,
      { method: 'POST', headers: adminHeaders }
    );
    assert.equal(restoreRes.status, 200);
    const restored = ((await restoreRes.json()) as {
      item: { sections: Array<{ blockType: string }> };
    }).item;
    assert.equal(restored.sections.length, 2);

    // Verify aggregated public CMS bundle includes published post & study program
    const cmsBundleRes = await fetch(`${baseUrl}/api/v1/public/cms?locale=id`);
    assert.equal(cmsBundleRes.status, 200);
    const cmsBundle = (await cmsBundleRes.json()) as {
      posts: Array<{ slug: string }>;
      studyPrograms: Array<{ code: string }>;
    };
    assert.equal(cmsBundle.posts.some((p) => p.slug === 'uji-kompetensi-2026'), true);
    assert.equal(cmsBundle.studyPrograms.some((p) => p.code === 'TJKT'), true);
  } finally {
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await db.close();
    await fs.rm(tmpStorage, { recursive: true, force: true });
  }
});
