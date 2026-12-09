import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import sharp from 'sharp';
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

async function createSamplePngBuffer(r = 20, g = 85, b = 150): Promise<Buffer> {
  return sharp({
    create: {
      width: 120,
      height: 120,
      channels: 4,
      background: { r, g, b, alpha: 1 },
    },
  })
    .png()
    .toBuffer();
}

function solveMathPrompt(prompt: string): number {
  const match = prompt.match(/(\d+)\s*\+\s*(\d+)/);
  assert.ok(match, `Unexpected challenge prompt: ${prompt}`);
  return Number.parseInt(match[1], 10) + Number.parseInt(match[2], 10);
}

test('Phase 10.2B: Additive migration preserves existing Phase 1-10.2A data & seeds GTK default categories', async () => {
  const tmpStorage = await fs.mkdtemp(path.join(os.tmpdir(), 'zenpro-p102b-mig-'));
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
    await runMigrations(db, migrationsDir);
    await seedDatabase(db, config);

    await db.query(
      "UPDATE school_settings SET school_name = 'SMK AL IHSAN KRIAN PRESERVED 10.2B' WHERE npsn = '69990338'"
    );

    const secondPass = await runMigrations(db, migrationsDir);
    assert.equal(secondPass.applied.length, 0, 'Additive migration should be idempotent');

    const schoolCheck = await db.query<{ school_name: string }>(
      "SELECT school_name FROM school_settings WHERE npsn = '69990338'"
    );
    assert.equal(schoolCheck.rows[0]?.school_name, 'SMK AL IHSAN KRIAN PRESERVED 10.2B');

    const categories = await db.query<{ code: string; staff_type: string }>(
      'SELECT code, staff_type FROM staff_positions ORDER BY sort_order ASC'
    );
    assert.ok(categories.rows.length >= 6, 'Default Guru & Tendik categories should be seeded');
    assert.ok(
      categories.rows.some((c) => c.staff_type === 'TEACHER'),
      'Seeded categories should include TEACHER'
    );
    assert.ok(
      categories.rows.some((c) => c.staff_type === 'STAFF'),
      'Seeded categories should include STAFF'
    );

    const alumniCount = await db.query<{ c: string }>('SELECT COUNT(*)::text AS c FROM alumni_memories');
    assert.equal(Number(alumniCount.rows[0].c), 0);
  } finally {
    await db.close();
    await fs.rm(tmpStorage, { recursive: true, force: true });
  }
});

test('Phase 10.2B: Principal Welcome, GTK Collaborative Moderation, Alumni Security, Media In-Use & Builder Integration', async () => {
  const tmpStorage = await fs.mkdtemp(path.join(os.tmpdir(), 'zenpro-p102b-full-'));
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
    // 1. Bootstrap SUPER_ADMIN & create EDITOR (Content Manager) + two CONTRIBUTOR (Teachers)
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

    const usersToCreate = [
      { fullName: 'Pengelola Konten', email: 'editor@sekolah.test', password: 'Editor#2026Strong!', roles: ['EDITOR'] },
      { fullName: 'Guru Satu', email: 'guru1@sekolah.test', password: 'Guru1#2026Strong!', roles: ['CONTRIBUTOR'] },
      { fullName: 'Guru Dua', email: 'guru2@sekolah.test', password: 'Guru2#2026Strong!', roles: ['CONTRIBUTOR'] },
    ];
    for (const u of usersToCreate) {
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

    // 2. Upload portrait PNG to Media Library for Principal Welcome
    const pngBuffer = await createSamplePngBuffer(25, 95, 165);
    const mediaForm = new FormData();
    mediaForm.append('file', new Blob([new Uint8Array(pngBuffer)], { type: 'image/png' }), 'kepala-sekolah.png');
    mediaForm.append('visibility', 'PUBLIC');
    mediaForm.append('altTextId', 'Foto Kepala Sekolah');

    const uploadRes = await fetch(`${baseUrl}/api/v1/admin/media/upload`, {
      method: 'POST',
      headers: superHeaders,
      body: mediaForm,
    });
    assert.equal(uploadRes.status, 201);
    const uploadedMedia = (await uploadRes.json()) as { item: { id: string; publicUrl: string } };
    const principalPhotoId = uploadedMedia.item.id;

    // 3. Principal Welcome: save DRAFT (not visible publicly), then PUBLISH & sync school_settings.principal_name
    const draftPrincipalRes = await fetch(`${baseUrl}/api/v1/admin/principal-welcome`, {
      method: 'PUT',
      headers: { ...superHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        principalName: 'Drs. H. Ahmad Hidayat, M.Pd.',
        personTitle: 'Kepala Sekolah',
        titleId: 'Sambutan Kepala Sekolah Tahun Ajaran 2026/2027',
        contentId: 'Assalamualaikum warahmatullahi wabarakatuh. Selamat datang di portal resmi sekolah kami.',
        titleEn: 'Principal Welcome Message',
        contentEn: 'Welcome to our official school portal.',
        closingSignature: 'Drs. H. Ahmad Hidayat, M.Pd.',
        mediaId: principalPhotoId,
        photoFocalPoint: 'top',
        isActive: true,
        submitAction: 'DRAFT',
      }),
    });
    assert.equal(draftPrincipalRes.status, 200);

    const cmsDraftCheck = await fetch(`${baseUrl}/api/v1/public/cms?locale=id`);
    const cmsDraftData = (await cmsDraftCheck.json()) as { principalWelcome: unknown };
    assert.equal(cmsDraftData.principalWelcome, null, 'DRAFT principal welcome must not appear publicly');

    // Publish Principal Welcome
    const pubPrincipalRes = await fetch(`${baseUrl}/api/v1/admin/principal-welcome`, {
      method: 'PUT',
      headers: { ...superHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        principalName: 'Drs. H. Ahmad Hidayat, M.Pd.',
        personTitle: 'Kepala Sekolah',
        titleId: 'Sambutan Kepala Sekolah Tahun Ajaran 2026/2027',
        contentId: 'Assalamualaikum warahmatullahi wabarakatuh. Selamat datang di portal resmi sekolah kami.',
        titleEn: 'Principal Welcome Message',
        contentEn: 'Welcome to our official school portal.',
        closingSignature: 'Drs. H. Ahmad Hidayat, M.Pd.',
        mediaId: principalPhotoId,
        photoFocalPoint: 'top',
        isActive: true,
        submitAction: 'PUBLISHED',
      }),
    });
    assert.equal(pubPrincipalRes.status, 200);

    const [cmsPubCheck, idPubCheck] = await Promise.all([
      fetch(`${baseUrl}/api/v1/public/cms?locale=id`),
      fetch(`${baseUrl}/api/v1/public/identity`),
    ]);
    const cmsPubData = (await cmsPubCheck.json()) as {
      principalWelcome: { principalName: string; photoUrl: string | null; photoFocalPoint: string } | null;
    };
    const idPubData = (await idPubCheck.json()) as {
      school: { principalName: string | null };
    };
    assert.equal(idPubData.school.principalName, 'Drs. H. Ahmad Hidayat, M.Pd.');
    assert.ok(cmsPubData.principalWelcome, 'Published principal welcome should appear in public CMS');
    assert.equal(cmsPubData.principalWelcome?.principalName, 'Drs. H. Ahmad Hidayat, M.Pd.');
    assert.equal(cmsPubData.principalWelcome?.photoFocalPoint, 'top');
    assert.ok(cmsPubData.principalWelcome?.photoUrl?.includes(principalPhotoId));

    // Media in-use guard MUST block deleting principal photo while referenced
    const delPrincipalPhotoRes = await fetch(`${baseUrl}/api/v1/admin/media/${principalPhotoId}`, {
      method: 'DELETE',
      headers: superHeaders,
    });
    assert.equal(delPrincipalPhotoRes.status, 409, 'Deleting media referenced by Principal Welcome must return 409');

    // 4. GTK Categories CRUD & GTK Collaborative Safe Own-Profile Moderation
    const catCreateRes = await fetch(`${baseUrl}/api/v1/admin/gtk/categories`, {
      method: 'POST',
      headers: { ...superHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: 'KEPALA_BENGKEL',
        nameId: 'Kepala Bengkel Praktik',
        nameEn: 'Workshop Coordinator',
        staffType: 'TEACHER',
        isActive: true,
        sortOrder: 50,
      }),
    });
    assert.equal(catCreateRes.status, 201);
    const createdCat = (await catCreateRes.json()) as { id: string };

    // Admin creates & publishes a GTK profile linked to guru1 with internal NIP/NUPTK
    const gtkCreateRes = await fetch(`${baseUrl}/api/v1/admin/gtk/profiles`, {
      method: 'POST',
      headers: { ...superHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        staffType: 'TEACHER',
        fullName: 'Budi Santoso, S.Pd.',
        positionId: createdCat.id,
        userId: guru1.userId,
        department: 'Teknik Komputer & Jaringan',
        subjectArea: 'Administrasi Sistem Jaringan',
        nip: '198801012015031001',
        nuptk: '1234567890123456',
        photoMediaId: principalPhotoId,
        photoFocalPoint: 'top',
        bioId: 'Pengajar jaringan komputer sejak 2015.',
        messageId: 'Belajar teknologi dengan disiplin dan integritas.',
        isActive: true,
        isVisible: true,
        sortOrder: 1,
        submitAction: 'PUBLISHED',
      }),
    });
    assert.equal(gtkCreateRes.status, 201);
    const createdGtk = (await gtkCreateRes.json()) as { id: string };

    // Verify public CMS returns GTK WITHOUT NIP or NUPTK!
    const cmsGtkCheck = await fetch(`${baseUrl}/api/v1/public/cms?locale=id`);
    const cmsGtkData = (await cmsGtkCheck.json()) as {
      staff: Array<Record<string, unknown>>;
    };
    const publicBudi = cmsGtkData.staff.find((s) => s.id === createdGtk.id);
    assert.ok(publicBudi, 'Published GTK profile must appear in public CMS');
    assert.equal(publicBudi.message, 'Belajar teknologi dengan disiplin dan integritas.');
    assert.equal('nip' in publicBudi, false, 'Public GTK payload MUST NOT expose NIP');
    assert.equal('nuptk' in publicBudi, false, 'Public GTK payload MUST NOT expose NUPTK');

    // Guru 2 CANNOT edit Guru 1's GTK profile (403)
    const guru2Hijack = await fetch(`${baseUrl}/api/v1/admin/gtk/profiles/${createdGtk.id}`, {
      method: 'PATCH',
      headers: { ...guru2.headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messageId: 'Pesan bajakan oleh orang lain' }),
    });
    assert.equal(guru2Hijack.status, 403);

    // Guru 1 edits own PUBLISHED profile -> MUST stage in pending_changes_json without altering live public message!
    const guru1SelfEdit = await fetch(`${baseUrl}/api/v1/admin/gtk/profiles/${createdGtk.id}`, {
      method: 'PATCH',
      headers: { ...guru1.headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messageId: 'Teruslah berkarya dan jadilah insan pembelajar sepanjang hayat.',
        photoFocalPoint: 'center',
      }),
    });
    assert.equal(guru1SelfEdit.status, 200);
    const selfEditBody = (await guru1SelfEdit.json()) as { mode: string; changeStatus: string };
    assert.equal(selfEditBody.mode, 'PENDING_CHANGE_REQUEST');
    assert.equal(selfEditBody.changeStatus, 'PENDING_REVIEW');

    // Verify live public profile is UNCHANGED before moderator approval
    const cmsBeforeReview = await fetch(`${baseUrl}/api/v1/public/cms?locale=id`);
    const cmsBeforeReviewData = (await cmsBeforeReview.json()) as {
      staff: Array<{ id: string; message: string; photoFocalPoint: string }>;
    };
    const publicBudiBefore = cmsBeforeReviewData.staff.find((s) => s.id === createdGtk.id);
    assert.equal(publicBudiBefore?.message, 'Belajar teknologi dengan disiplin dan integritas.');
    assert.equal(publicBudiBefore?.photoFocalPoint, 'top');

    // Content Manager (EDITOR) approves the pending GTK change request
    const editorApproveGtk = await fetch(`${baseUrl}/api/v1/admin/gtk/profiles/${createdGtk.id}/review`, {
      method: 'POST',
      headers: { ...editor.headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision: 'APPROVE_PUBLISH' }),
    });
    assert.equal(editorApproveGtk.status, 200);

    // Verify live public profile now reflects approved update
    const cmsAfterReview = await fetch(`${baseUrl}/api/v1/public/cms?locale=id`);
    const cmsAfterReviewData = (await cmsAfterReview.json()) as {
      staff: Array<{ id: string; message: string; photoFocalPoint: string }>;
    };
    const publicBudiAfter = cmsAfterReviewData.staff.find((s) => s.id === createdGtk.id);
    assert.equal(publicBudiAfter?.message, 'Teruslah berkarya dan jadilah insan pembelajar sepanjang hayat.');
    assert.equal(publicBudiAfter?.photoFocalPoint, 'center');

    // 5. Chapters & Memories Alumni — Public Submission Security, Upload Validation & Moderation
    const chRes1 = await fetch(`${baseUrl}/api/v1/public/alumni/challenge`);
    assert.equal(chRes1.status, 200);
    const ch1 = (await chRes1.json()) as { prompt: string; challengeToken: string };
    const ans1 = solveMathPrompt(ch1.prompt);

    // 5a. Honeypot submission rejected with 400
    const honeypotRes = await fetch(`${baseUrl}/api/v1/public/alumni/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        alumniName: 'Spam Bot',
        batchYear: 2019,
        category: 'Kenangan Sekolah',
        message: 'Ini pesan otomatis yang seharusnya ditolak honeypot.',
        website: 'http://bot.example.com',
        challengeToken: ch1.challengeToken,
        challengeAnswer: ans1,
      }),
    });
    assert.equal(honeypotRes.status, 400);

    // 5b. Wrong challenge answer rejected with 400
    const badChallengeRes = await fetch(`${baseUrl}/api/v1/public/alumni/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        alumniName: 'Dewi Lestari',
        batchYear: 2019,
        category: 'Kenangan Sekolah',
        message: 'Kenangan masa sekolah yang tak terlupakan bersama teman-teman.',
        challengeToken: ch1.challengeToken,
        challengeAnswer: ans1 + 99,
      }),
    });
    assert.equal(badChallengeRes.status, 400);

    // 5c. Spoofed HTML file disguised as .png MUST be rejected (400)
    const spoofForm = new FormData();
    spoofForm.append('alumniName', 'Penguji Keamanan');
    spoofForm.append('batchYear', '2020');
    spoofForm.append('category', 'Pesan dan Kesan');
    spoofForm.append('message', 'Mencoba mengunggah file HTML yang menyamar sebagai gambar PNG.');
    spoofForm.append('challengeToken', ch1.challengeToken);
    spoofForm.append('challengeAnswer', String(ans1));
    spoofForm.append(
      'photo',
      new Blob(['<html><script>alert(1)</script></html>'], { type: 'image/png' }),
      'fake-avatar.png'
    );
    const spoofRes = await fetch(`${baseUrl}/api/v1/public/alumni/submit`, {
      method: 'POST',
      body: spoofForm,
    });
    assert.equal(spoofRes.status, 400, 'Spoofed HTML disguised as PNG must be rejected');

    // 5d. Valid public alumni submission WITH real PNG photo -> re-encoded to WebP in Media Library, forced PENDING_REVIEW
    const alumniPng = await createSamplePngBuffer(210, 120, 40);
    const validAlumniForm = new FormData();
    validAlumniForm.append('alumniName', 'Aulia Rahman');
    validAlumniForm.append('batchYear', '2018');
    validAlumniForm.append('graduationYear', '2021');
    validAlumniForm.append('category', 'Kenangan Sekolah');
    validAlumniForm.append(
      'message',
      'Banyak ilmu praktik dan nilai kedisiplinan yang menjadi bekal karier saya hari ini.'
    );
    validAlumniForm.append('photoFocalPoint', 'top');
    validAlumniForm.append('challengeToken', ch1.challengeToken);
    validAlumniForm.append('challengeAnswer', String(ans1));
    validAlumniForm.append('photo', new Blob([new Uint8Array(alumniPng)], { type: 'image/png' }), 'aulia.png');

    const alumniSubmitRes = await fetch(`${baseUrl}/api/v1/public/alumni/submit`, {
      method: 'POST',
      body: validAlumniForm,
    });
    assert.equal(alumniSubmitRes.status, 201);
    const submittedAlumni = (await alumniSubmitRes.json()) as { id: string; status: string };
    assert.equal(submittedAlumni.status, 'PENDING_REVIEW');

    // Public alumni list MUST NOT show unmoderated submission
    const pubAlumniBefore = await fetch(`${baseUrl}/api/v1/public/alumni`);
    const pubAlumniBeforeData = (await pubAlumniBefore.json()) as { items: Array<{ id: string }> };
    assert.equal(pubAlumniBeforeData.items.length, 0);

    // Fetch alumni admin list to inspect uploaded WebP mediaId & test Media In-Use guard
    const adminAlumniListRes = await fetch(`${baseUrl}/api/v1/admin/alumni?status=PENDING_REVIEW`, {
      headers: editor.headers,
    });
    assert.equal(adminAlumniListRes.status, 200);
    const adminAlumniList = (await adminAlumniListRes.json()) as {
      items: Array<{ id: string; photoMediaId: string | null; photoUrl: string | null }>;
    };
    const pendingItem = adminAlumniList.items.find((i) => i.id === submittedAlumni.id);
    assert.ok(pendingItem?.photoMediaId, 'Alumni photo should be stored in unified Media Library');

    const delAlumniMediaRes = await fetch(`${baseUrl}/api/v1/admin/media/${pendingItem.photoMediaId}`, {
      method: 'DELETE',
      headers: superHeaders,
    });
    assert.equal(delAlumniMediaRes.status, 409, 'Deleting media referenced by Alumni Memory must return 409');

    // Moderator (EDITOR) approves alumni submission -> appears publicly!
    const approveAlumniRes = await fetch(`${baseUrl}/api/v1/admin/alumni/${submittedAlumni.id}/moderate`, {
      method: 'POST',
      headers: { ...editor.headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision: 'APPROVE_PUBLISH' }),
    });
    assert.equal(approveAlumniRes.status, 200);

    const pubAlumniAfter = await fetch(`${baseUrl}/api/v1/public/alumni`);
    const pubAlumniAfterData = (await pubAlumniAfter.json()) as {
      items: Array<{ id: string; alumniName: string; photoUrl: string | null; batchYear: number }>;
    };
    assert.equal(pubAlumniAfterData.items.length, 1);
    assert.equal(pubAlumniAfterData.items[0].alumniName, 'Aulia Rahman');
    assert.equal(pubAlumniAfterData.items[0].batchYear, 2018);
    assert.ok(pubAlumniAfterData.items[0].photoUrl?.includes(pendingItem.photoMediaId));

    // Verify public media endpoint actually serves the optimized WebP portrait
    const servedPhotoRes = await fetch(`${baseUrl}${pubAlumniAfterData.items[0].photoUrl}`);
    assert.equal(servedPhotoRes.status, 200);
    assert.equal(servedPhotoRes.headers.get('content-type'), 'image/webp');

    // 5e. Second submission rejected with moderation note -> stays hidden from public
    const sub2Res = await fetch(`${baseUrl}/api/v1/public/alumni/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        alumniName: 'Kiriman Ditolak',
        batchYear: 2022,
        category: 'Bebas / Lainnya',
        message: 'Konten percobaan yang akan ditolak oleh moderator sekolah.',
        challengeToken: ch1.challengeToken,
        challengeAnswer: ans1,
      }),
    });
    assert.equal(sub2Res.status, 201);
    const sub2 = (await sub2Res.json()) as { id: string };

    const rejectRes = await fetch(`${baseUrl}/api/v1/admin/alumni/${sub2.id}/moderate`, {
      method: 'POST',
      headers: { ...editor.headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision: 'REJECT', moderationNote: 'Bahasa kurang sesuai pedoman sekolah.' }),
    });
    assert.equal(rejectRes.status, 200);

    const pubAlumniFinal = await fetch(`${baseUrl}/api/v1/public/alumni`);
    const pubAlumniFinalData = (await pubAlumniFinal.json()) as { items: Array<{ id: string }> };
    assert.equal(pubAlumniFinalData.items.length, 1, 'Rejected alumni memory must stay hidden');

    // 6. Visual Website Builder supports all 3 new Phase 10.2B blocks
    const pageCreateRes = await fetch(`${baseUrl}/api/v1/admin/pages`, {
      method: 'POST',
      headers: { ...superHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        slug: 'komunitas-sekolah-102b',
        templateCode: 'BLANK',
        titleId: 'Komunitas & Identitas Sekolah',
        titleEn: 'School Community & Identity',
      }),
    });
    assert.equal(pageCreateRes.status, 201);
    const createdPage = (await pageCreateRes.json()) as { item?: { id: string } };
    const createdPageId = createdPage.item?.id;
    assert.ok(createdPageId, 'Expected created page ID');

    const builderUpdateRes = await fetch(`${baseUrl}/api/v1/admin/pages/${createdPageId}/builder`, {
      method: 'PUT',
      headers: { ...superHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        titleId: 'Komunitas & Identitas Sekolah',
        titleEn: 'School Community & Identity',
        sections: [
          {
            id: 'blk-principal',
            blockType: 'principal_welcome',
            isVisible: true,
            props: createDefaultProps('principal_welcome'),
          },
          {
            id: 'blk-gtk',
            blockType: 'gtk_directory',
            isVisible: true,
            props: createDefaultProps('gtk_directory'),
          },
          {
            id: 'blk-alumni',
            blockType: 'alumni_memories',
            isVisible: true,
            props: createDefaultProps('alumni_memories'),
          },
        ],
      }),
    });
    assert.equal(builderUpdateRes.status, 200, 'Visual Website Builder must save Phase 10.2B blocks cleanly');

    // 7. Audit logs recorded for Principal Welcome, GTK moderation & Alumni moderation
    const auditCheck = await db.query<{ action: string }>(
      `SELECT DISTINCT action FROM audit_logs
       WHERE action IN (
         'principal_welcome.update',
         'gtk.profile.change_requested',
         'gtk.profile.approve_publish',
         'alumni.public.submit',
         'alumni.moderate.approve_publish',
         'alumni.moderate.reject'
       )`
    );
    assert.equal(auditCheck.rows.length, 6, 'All key Phase 10.2B actions must be recorded in audit_logs');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await db.close();
    await fs.rm(tmpStorage, { recursive: true, force: true });
  }
});
