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

const VALID_PDF = Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF', 'ascii');
const SPOOFED_HTML = Buffer.from('<html><script>alert(1)</script></html>', 'utf8');

function extractCookie(setCookieHeader: string | null): string {
  assert.ok(setCookieHeader, 'Expected Set-Cookie header');
  return setCookieHeader.split(';')[0];
}

test('Phase 6 Services (Events, Gallery, Downloads, Private Complaints + RBAC) & Phase 7 SEO + Backups', async () => {
  const tmpStorage = await fs.mkdtemp(path.join(os.tmpdir(), 'zenpro-p67-storage-'));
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
        fullName: 'Super Admin P67',
        email: 'admin67@smkalihsankrian.test',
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

    // Create 2 COMPLAINT_HANDLER users + 1 EDITOR user for RBAC/IDOR testing
    const createUser = async (fullName: string, email: string, roles: string[]) => {
      const res = await fetch(`${baseUrl}/api/v1/admin/users`, {
        method: 'POST',
        headers: { ...adminHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({ fullName, email, password: 'StaffPassword#2026!', roles }),
      });
      assert.equal(res.status, 201);
      const created = (await res.json()) as { id: string };
      const loginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: 'StaffPassword#2026!' }),
      });
      assert.equal(loginRes.status, 200);
      const cookie = extractCookie(loginRes.headers.get('set-cookie'));
      const loginJson = (await loginRes.json()) as { csrfToken: string };
      return {
        id: created.id,
        headers: { Cookie: cookie, 'X-CSRF-Token': loginJson.csrfToken },
      };
    };

    const handlerA = await createUser('Petugas Pengaduan A', 'handler-a@smkalihsankrian.test', ['COMPLAINT_HANDLER']);
    const handlerB = await createUser('Petugas Pengaduan B', 'handler-b@smkalihsankrian.test', ['COMPLAINT_HANDLER']);
    const editor = await createUser('Editor P67', 'editor67@smkalihsankrian.test', ['EDITOR']);

    // =========================================================================
    // PHASE 6A: EVENTS & ACADEMIC CALENDAR
    // =========================================================================
    const draftEventRes = await fetch(`${baseUrl}/api/v1/admin/events`, {
      method: 'POST',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        titleId: 'Agenda Internal Draft',
        descriptionId: 'Deskripsi agenda draft internal sekolah.',
        startsAt: '2026-08-01T08:00:00.000Z',
        status: 'DRAFT',
      }),
    });
    assert.equal(draftEventRes.status, 201);

    const pubEventRes = await fetch(`${baseUrl}/api/v1/admin/events`, {
      method: 'POST',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        titleId: 'Ujian Kompetensi Keahlian 2026',
        descriptionId: 'Pelaksanaan uji kompetensi siswa kelas XII di laboratorium resmi.',
        titleEn: 'Vocational Competency Exam 2026',
        descriptionEn: 'Official practical vocational examination for grade XII students.',
        startsAt: '2026-09-10T07:30:00.000Z',
        location: 'Laboratorium Terpadu',
        status: 'PUBLISHED',
      }),
    });
    assert.equal(pubEventRes.status, 201);

    const calRes = await fetch(`${baseUrl}/api/v1/admin/events/calendars`, {
      method: 'POST',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        academicYear: '2026/2027',
        titleId: 'Awal Semester Ganjil',
        titleEn: 'Start of Odd Semester',
        startDate: '2026-07-13',
        endDate: '2026-07-17',
        isPublished: true,
      }),
    });
    assert.equal(calRes.status, 201);

    const pubEventsList = await fetch(`${baseUrl}/api/v1/public/events?locale=en`);
    assert.equal(pubEventsList.status, 200);
    const pubEventsJson = (await pubEventsList.json()) as {
      events: Array<{ title: string }>;
      calendars: Array<{ title: string }>;
    };
    assert.equal(pubEventsJson.events.length, 1);
    assert.equal(pubEventsJson.events[0].title, 'Vocational Competency Exam 2026');
    assert.equal(pubEventsJson.calendars.length, 1);
    assert.equal(pubEventsJson.calendars[0].title, 'Start of Odd Semester');

    // =========================================================================
    // PHASE 6B: PHOTO & VIDEO GALLERY
    // =========================================================================
    const hiddenAlbumRes = await fetch(`${baseUrl}/api/v1/admin/gallery`, {
      method: 'POST',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        galleryType: 'PHOTO',
        titleId: 'Album Tersembunyi',
        isVisible: false,
      }),
    });
    assert.equal(hiddenAlbumRes.status, 201);

    const videoAlbumRes = await fetch(`${baseUrl}/api/v1/admin/gallery`, {
      method: 'POST',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        galleryType: 'VIDEO',
        titleId: 'Profil Video SMK',
        isVisible: true,
      }),
    });
    assert.equal(videoAlbumRes.status, 201);
    const videoAlbum = (await videoAlbumRes.json()) as { id: string };

    // Reject malicious non-YouTube URL
    const badVideoItem = await fetch(`${baseUrl}/api/v1/admin/gallery/${videoAlbum.id}/items`, {
      method: 'POST',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ youtubeUrl: 'javascript:alert(1)' }),
    });
    assert.equal(badVideoItem.status, 400);

    // Accept valid YouTube URL
    const goodVideoItem = await fetch(`${baseUrl}/api/v1/admin/gallery/${videoAlbum.id}/items`, {
      method: 'POST',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        youtubeUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        captionId: 'Video Profil Resmi',
      }),
    });
    assert.equal(goodVideoItem.status, 201);

    const pubGalleries = await fetch(`${baseUrl}/api/v1/public/galleries?locale=id`);
    assert.equal(pubGalleries.status, 200);
    const pubGalJson = (await pubGalleries.json()) as {
      items: Array<{ title: string; items: Array<{ youtubeVideoId: string | null }> }>;
    };
    assert.equal(pubGalJson.items.length, 1);
    assert.equal(pubGalJson.items[0].title, 'Profil Video SMK');
    assert.equal(pubGalJson.items[0].items[0].youtubeVideoId, 'dQw4w9WgXcQ');

    // =========================================================================
    // PHASE 6C: DOWNLOAD CENTER (APPROVED PUBLIC GATING)
    // =========================================================================
    const dlListAdmin = await fetch(`${baseUrl}/api/v1/admin/downloads`, { headers: adminHeaders });
    const dlMeta = (await dlListAdmin.json()) as { categories: Array<{ id: string }> };
    const dlCategoryId = dlMeta.categories[0].id;

    const dlForm = new FormData();
    dlForm.append('categoryId', dlCategoryId);
    dlForm.append('titleId', 'Brosur Informasi Sekolah');
    dlForm.append('isApproved', 'false');
    dlForm.append('file', new Blob([VALID_PDF], { type: 'application/pdf' }), 'brosur-resmi.pdf');

    const dlUploadRes = await fetch(`${baseUrl}/api/v1/admin/downloads/upload`, {
      method: 'POST',
      headers: adminHeaders,
      body: dlForm,
    });
    assert.equal(dlUploadRes.status, 201);
    const uploadedDoc = (await dlUploadRes.json()) as { id: string };

    // Unapproved document must be blocked (404) publicly
    const blockedDlRes = await fetch(`${baseUrl}/api/v1/public/downloads/${uploadedDoc.id}/file`);
    assert.equal(blockedDlRes.status, 404);

    // Approve document -> now downloadable with attachment & nosniff headers
    const approveDlRes = await fetch(`${baseUrl}/api/v1/admin/downloads/${uploadedDoc.id}`, {
      method: 'PATCH',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ isApproved: true }),
    });
    assert.equal(approveDlRes.status, 200);

    const allowedDlRes = await fetch(`${baseUrl}/api/v1/public/downloads/${uploadedDoc.id}/file`);
    assert.equal(allowedDlRes.status, 200);
    assert.equal(allowedDlRes.headers.get('x-content-type-options'), 'nosniff');
    assert.match(allowedDlRes.headers.get('content-disposition') || '', /attachment;/);

    // =========================================================================
    // PHASE 6D: PRIVATE COMPLAINTS + STRICT RBAC / IDOR SCOPING
    // =========================================================================
    const compCatsRes = await fetch(`${baseUrl}/api/v1/public/complaints/categories?locale=id`);
    assert.equal(compCatsRes.status, 200);
    const compCats = (await compCatsRes.json()) as { items: Array<{ id: string }> };
    const compCatId = compCats.items[0].id;

    const submitCompRes = await fetch(`${baseUrl}/api/v1/public/complaints`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        categoryId: compCatId,
        subject: 'Perbaikan Fasilitas Lab Jaringan',
        description: 'Beberapa kursi dan kabel konektor di ruang praktik memerlukan penggantian berkala.',
        reporterName: 'Wali Murid Uji',
        reporterContact: '081200000000',
      }),
    });
    assert.equal(submitCompRes.status, 201);
    const receipt = (await submitCompRes.json()) as {
      complaintId: string;
      ticketCode: string;
      accessSecret: string;
      status: string;
    };
    assert.match(receipt.ticketCode, /^ADU-\d{4}-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/);
    assert.equal(receipt.status, 'SUBMITTED');

    // Reject spoofed HTML evidence upload
    const badAttForm = new FormData();
    badAttForm.append('ticketCode', receipt.ticketCode);
    badAttForm.append('accessSecret', receipt.accessSecret);
    badAttForm.append('file', new Blob([SPOOFED_HTML], { type: 'application/pdf' }), 'spoof.pdf');
    const badAttRes = await fetch(`${baseUrl}/api/v1/public/complaints/attachments`, {
      method: 'POST',
      body: badAttForm,
    });
    assert.equal(badAttRes.status, 400);

    // Upload valid private PDF evidence
    const goodAttForm = new FormData();
    goodAttForm.append('ticketCode', receipt.ticketCode);
    goodAttForm.append('accessSecret', receipt.accessSecret);
    goodAttForm.append('file', new Blob([VALID_PDF], { type: 'application/pdf' }), 'bukti-fasilitas.pdf');
    const goodAttRes = await fetch(`${baseUrl}/api/v1/public/complaints/attachments`, {
      method: 'POST',
      body: goodAttForm,
    });
    assert.equal(goodAttRes.status, 201);
    const attJson = (await goodAttRes.json()) as { id: string; mediaAssetId: string };

    // Private complaint evidence MUST NOT be served by public /api/v1/media/:id
    const leakCheck = await fetch(`${baseUrl}/api/v1/media/${attJson.mediaAssetId}`);
    assert.equal(leakCheck.status, 404);

    // Public track with wrong secret -> 404
    const wrongTrack = await fetch(`${baseUrl}/api/v1/public/complaints/track`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ticketCode: receipt.ticketCode, accessSecret: 'WRONGCOD' }),
    });
    assert.equal(wrongTrack.status, 404);

    // Handler A cannot access unassigned complaint (403 IDOR prevention!)
    const handlerAUnassigned = await fetch(`${baseUrl}/api/v1/admin/complaints/${receipt.complaintId}`, {
      headers: handlerA.headers,
    });
    assert.equal(handlerAUnassigned.status, 403);

    // Super Admin assigns complaint to Handler A
    const assignRes = await fetch(`${baseUrl}/api/v1/admin/complaints/${receipt.complaintId}/assign`, {
      method: 'PATCH',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ assignedToId: handlerA.id }),
    });
    assert.equal(assignRes.status, 200);

    // Handler A can now view detail, download private attachment, reply, and resolve
    const handlerADetail = await fetch(`${baseUrl}/api/v1/admin/complaints/${receipt.complaintId}`, {
      headers: handlerA.headers,
    });
    assert.equal(handlerADetail.status, 200);

    const handlerADownload = await fetch(
      `${baseUrl}/api/v1/admin/complaints/${receipt.complaintId}/attachments/${attJson.id}/download`,
      { headers: handlerA.headers }
    );
    assert.equal(handlerADownload.status, 200);

    // Handler B STILL gets 403 on detail AND attachment download (IDOR blocked!)
    const handlerBBlocked = await fetch(`${baseUrl}/api/v1/admin/complaints/${receipt.complaintId}`, {
      headers: handlerB.headers,
    });
    assert.equal(handlerBBlocked.status, 403);

    const handlerBAttBlocked = await fetch(
      `${baseUrl}/api/v1/admin/complaints/${receipt.complaintId}/attachments/${attJson.id}/download`,
      { headers: handlerB.headers }
    );
    assert.equal(handlerBAttBlocked.status, 403);

    // Handler A replies & resolves
    const staffReplyRes = await fetch(`${baseUrl}/api/v1/admin/complaints/${receipt.complaintId}/reply`, {
      method: 'POST',
      headers: { ...handlerA.headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'Terima kasih, teknisi sarana telah melakukan perbaikan.' }),
    });
    assert.equal(staffReplyRes.status, 201);

    const resolveRes = await fetch(`${baseUrl}/api/v1/admin/complaints/${receipt.complaintId}/status`, {
      method: 'PATCH',
      headers: { ...handlerA.headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'RESOLVED', note: 'Perbaikan selesai diverifikasi.' }),
    });
    assert.equal(resolveRes.status, 200);

    // Public reporter tracks ticket and sees RESOLVED + staff reply
    const validTrack = await fetch(`${baseUrl}/api/v1/public/complaints/track`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ticketCode: receipt.ticketCode, accessSecret: receipt.accessSecret }),
    });
    assert.equal(validTrack.status, 200);
    const trackedJson = (await validTrack.json()) as {
      status: string;
      messages: Array<{ senderType: string; message: string }>;
    };
    assert.equal(trackedJson.status, 'RESOLVED');
    assert.equal(trackedJson.messages.length, 1);
    assert.equal(trackedJson.messages[0].senderType, 'STAFF');

    // Audit logs must never leak the plaintext accessSecret
    const auditLogsRes = await db.query<{ metadata: unknown }>('SELECT metadata FROM audit_logs');
    const serializedAudits = JSON.stringify(auditLogsRes.rows);
    assert.equal(serializedAudits.includes(receipt.accessSecret), false);

    // =========================================================================
    // PHASE 7: DYNAMIC SEO (/robots.txt, /sitemap.xml) & READINESS + BACKUPS
    // =========================================================================
    // Create 1 PUBLISHED post and 1 DRAFT post to verify sitemap exclusion
    const pubPostRes = await fetch(`${baseUrl}/api/v1/admin/posts`, {
      method: 'POST',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        postType: 'NEWS',
        slug: 'berita-sitemap-terbit',
        status: 'PUBLISHED',
        translations: {
          id: {
            title: 'Berita Terbit Sitemap',
            excerpt: 'Ringkasan berita terbit untuk sitemap.',
            paragraphs: ['Paragraf resmi berita terbit.'],
            translationStatus: 'PUBLISHED',
          },
        },
      }),
    });
    assert.equal(pubPostRes.status, 201);

    const draftPostRes = await fetch(`${baseUrl}/api/v1/admin/posts`, {
      method: 'POST',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        postType: 'NEWS',
        slug: 'berita-sitemap-rahasia-draft',
        status: 'DRAFT',
        translations: {
          id: {
            title: 'Draft Internal',
            excerpt: 'Tidak boleh masuk sitemap.',
            paragraphs: ['Draft internal.'],
            translationStatus: 'DRAFT',
          },
        },
      }),
    });
    assert.equal(draftPostRes.status, 201);

    const robotsRes = await fetch(`${baseUrl}/robots.txt`);
    assert.equal(robotsRes.status, 200);
    const robotsTxt = await robotsRes.text();
    assert.match(robotsTxt, /Disallow:\s*\/admin\//);
    assert.match(robotsTxt, /Disallow:\s*\/api\//);
    assert.match(robotsTxt, /Sitemap:.*\/sitemap\.xml/);

    const sitemapRes = await fetch(`${baseUrl}/sitemap.xml`);
    assert.equal(sitemapRes.status, 200);
    const sitemapXml = await sitemapRes.text();
    assert.equal(sitemapXml.includes('/id/berita/berita-sitemap-terbit'), true);
    assert.equal(sitemapXml.includes('/en/berita/berita-sitemap-terbit'), true);
    assert.equal(sitemapXml.includes('berita-sitemap-rahasia-draft'), false);
    assert.equal(sitemapXml.includes('hreflang="id"'), true);
    assert.equal(sitemapXml.includes('hreflang="en"'), true);

    // System readiness check
    const readinessRes = await fetch(`${baseUrl}/api/v1/admin/system/readiness`, {
      headers: adminHeaders,
    });
    assert.equal(readinessRes.status, 200);
    const readinessJson = (await readinessRes.json()) as {
      seo: { publishedPostsCount: number };
      counts: { events: number; galleries: number; approvedDownloads: number; complaints: number };
    };
    assert.equal(readinessJson.seo.publishedPostsCount, 1);
    assert.equal(readinessJson.counts.approvedDownloads, 1);
    assert.equal(readinessJson.counts.complaints, 1);

    // EDITOR denied backup.manage (403)
    const editorBackupDenied = await fetch(`${baseUrl}/api/v1/admin/system/backups/export`, {
      method: 'POST',
      headers: editor.headers,
    });
    assert.equal(editorBackupDenied.status, 403);

    // Super Admin exports logical backup -> verify no password_hash or access_secret_hash leaked
    const backupRes = await fetch(`${baseUrl}/api/v1/admin/system/backups/export`, {
      method: 'POST',
      headers: adminHeaders,
    });
    assert.equal(backupRes.status, 200);
    const backupPayload = (await backupRes.json()) as Record<string, unknown>;
    const rawBackup = JSON.stringify(backupPayload);
    assert.equal(rawBackup.includes('password_hash'), false);
    assert.equal(rawBackup.includes('access_secret_hash'), false);
    assert.equal(rawBackup.includes('nik_encrypted'), false);

    // Verify untampered snapshot -> valid: true
    const verifyOkRes = await fetch(`${baseUrl}/api/v1/admin/system/backups/verify`, {
      method: 'POST',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify(backupPayload),
    });
    assert.equal(verifyOkRes.status, 200);
    const verifyOkJson = (await verifyOkRes.json()) as { valid: boolean; npsn: string };
    assert.equal(verifyOkJson.valid, true);
    assert.equal(verifyOkJson.npsn, '69990338');

    // Tamper snapshot -> valid: false
    const tampered = structuredClone(backupPayload) as { school: { schoolName: string } };
    tampered.school.schoolName = 'TAMPERED SCHOOL';
    const verifyFailRes = await fetch(`${baseUrl}/api/v1/admin/system/backups/verify`, {
      method: 'POST',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify(tampered),
    });
    assert.equal(verifyFailRes.status, 200);
    const verifyFailJson = (await verifyFailRes.json()) as { valid: boolean };
    assert.equal(verifyFailJson.valid, false);
  } finally {
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await db.close();
    await fs.rm(tmpStorage, { recursive: true, force: true });
  }
});
