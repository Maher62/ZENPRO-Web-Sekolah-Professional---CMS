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

test('Phase 4 Public Portal & Phase 5 PPDB/SPMB end-to-end integration', async () => {
  const tmpStorage = await fs.mkdtemp(path.join(os.tmpdir(), 'zenpro-p45-storage-'));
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
    // 1. Bootstrap Super Admin & create CONTRIBUTOR for RBAC negative testing
    const setupRes = await fetch(`${baseUrl}/api/v1/auth/bootstrap`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Super Admin P45',
        email: 'admin45@smkalihsankrian.test',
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

    const createContribRes = await fetch(`${baseUrl}/api/v1/admin/users`, {
      method: 'POST',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Kontributor P45',
        email: 'contrib45@smkalihsankrian.test',
        password: 'ContribPassword#2026!',
        roles: ['CONTRIBUTOR'],
      }),
    });
    assert.equal(createContribRes.status, 201);

    const contribLogin = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'contrib45@smkalihsankrian.test',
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

    // 2. PHASE 4: Channels default to inactive/hidden on public endpoint
    const initialChannelsRes = await fetch(`${baseUrl}/api/v1/public/channels?locale=id`);
    assert.equal(initialChannelsRes.status, 200);
    const initialChannels = (await initialChannelsRes.json()) as {
      whatsapp: unknown[];
      socialLinks: unknown[];
      map: { latitude: number | null; longitude: number | null };
    };
    assert.equal(initialChannels.whatsapp.length, 0);
    assert.equal(initialChannels.socialLinks.length, 0);
    assert.equal(initialChannels.map.latitude, null);

    // Reject activating WhatsApp without phone number
    const badWaRes = await fetch(`${baseUrl}/api/v1/admin/channels/whatsapp/PPDB`, {
      method: 'PUT',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ isActive: true, phoneNumberE164: '' }),
    });
    assert.equal(badWaRes.status, 400);

    // Configure & activate PPDB WhatsApp, Instagram social link, and map coordinates
    const waUpdateRes = await fetch(`${baseUrl}/api/v1/admin/channels/whatsapp/PPDB`, {
      method: 'PUT',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phoneNumberE164: '+6281234567890',
        defaultMessageId: 'Halo Panitia PPDB SMK Al Ihsan Krian',
        isActive: true,
      }),
    });
    assert.equal(waUpdateRes.status, 200);

    const socUpdateRes = await fetch(`${baseUrl}/api/v1/admin/channels/social/INSTAGRAM`, {
      method: 'PUT',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        label: 'Instagram Resmi',
        url: 'https://instagram.com/smkalihsankrian',
        isVisible: true,
      }),
    });
    assert.equal(socUpdateRes.status, 200);

    const mapUpdateRes = await fetch(`${baseUrl}/api/v1/admin/channels/map`, {
      method: 'PUT',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ latitude: -7.4072, longitude: 112.5835 }),
    });
    assert.equal(mapUpdateRes.status, 200);

    const pubChannelsRes = await fetch(`${baseUrl}/api/v1/public/channels?locale=id`);
    assert.equal(pubChannelsRes.status, 200);
    const pubChannels = (await pubChannelsRes.json()) as {
      whatsapp: Array<{ channelCode: string; waUrl: string }>;
      socialLinks: Array<{ platform: string; url: string }>;
      map: { latitude: number; longitude: number };
    };
    assert.equal(pubChannels.whatsapp.length, 1);
    assert.equal(pubChannels.whatsapp[0].channelCode, 'PPDB');
    assert.ok(pubChannels.whatsapp[0].waUrl.startsWith('https://wa.me/6281234567890'));
    assert.equal(pubChannels.socialLinks.length, 1);
    assert.equal(pubChannels.socialLinks[0].platform, 'INSTAGRAM');
    assert.equal(pubChannels.map.latitude, -7.4072);

    // 3. PHASE 4: Public Search excludes DRAFT posts and returns PUBLISHED posts & active study programs
    const progRes = await fetch(`${baseUrl}/api/v1/admin/school/study-programs`, {
      method: 'POST',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: 'TJKT',
        nameId: 'Teknik Jaringan Komputer dan Telekomunikasi',
        summaryId: 'Kompetensi jaringan fiber optik dan server.',
        descriptionId: 'Deskripsi kompetensi jaringan fiber optik.',
        nameEn: 'Computer Network and Telecommunications Engineering',
        summaryEn: 'Fiber optic networking and server administration.',
        descriptionEn: 'Full vocational description.',
        isActive: true,
      }),
    });
    assert.equal(progRes.status, 201);
    const progJson = (await progRes.json()) as { id?: string; item?: { id: string } };
    const programId = progJson.id || progJson.item?.id;
    assert.ok(programId, 'Expected created study program id');

    // Create 1 DRAFT post and 1 PUBLISHED post
    const draftPostRes = await fetch(`${baseUrl}/api/v1/admin/posts`, {
      method: 'POST',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        postType: 'NEWS',
        slug: 'rahasia-draft-internal',
        status: 'DRAFT',
        translations: {
          id: {
            title: 'Kabar Rahasia Fiber Internal',
            excerpt: 'Belum terbit',
            paragraphs: ['Konten draft belum boleh muncul di pencarian.'],
            translationStatus: 'DRAFT',
          },
        },
      }),
    });
    assert.equal(draftPostRes.status, 201);

    const pubPostRes = await fetch(`${baseUrl}/api/v1/admin/posts`, {
      method: 'POST',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        postType: 'NEWS',
        slug: 'pembukaan-lab-fiber-2026',
        status: 'PUBLISHED',
        translations: {
          id: {
            title: 'Pembukaan Lab Fiber Optik 2026',
            excerpt: 'Laboratorium baru untuk siswa TJKT.',
            paragraphs: ['SMK Al Ihsan Krian meresmikan lab praktik fiber optik.'],
            translationStatus: 'PUBLISHED',
          },
        },
      }),
    });
    assert.equal(pubPostRes.status, 201);

    const searchRes = await fetch(`${baseUrl}/api/v1/public/search?q=Fiber&locale=id`);
    assert.equal(searchRes.status, 200);
    const searchData = (await searchRes.json()) as {
      posts: Array<{ slug: string }>;
      studyPrograms: Array<{ code: string }>;
      totalCount: number;
    };
    assert.equal(searchData.posts.some((p) => p.slug === 'pembukaan-lab-fiber-2026'), true);
    assert.equal(searchData.posts.some((p) => p.slug === 'rahasia-draft-internal'), false);
    assert.equal(searchData.studyPrograms.some((sp) => sp.code === 'TJKT'), true);

    // 4. PHASE 5: PPDB Overview starts closed, then opens after Admin creates Period + Track + Requirement
    const closedOverviewRes = await fetch(`${baseUrl}/api/v1/public/ppdb/overview?locale=id`);
    assert.equal(closedOverviewRes.status, 200);
    const closedOverview = (await closedOverviewRes.json()) as { isOpen: boolean };
    assert.equal(closedOverview.isOpen, false);

    // CONTRIBUTOR must be denied access to /api/v1/admin/ppdb/periods (403)
    const contribDenied = await fetch(`${baseUrl}/api/v1/admin/ppdb/periods`, {
      headers: contribHeaders,
    });
    assert.equal(contribDenied.status, 403);

    const periodRes = await fetch(`${baseUrl}/api/v1/admin/ppdb/periods`, {
      method: 'POST',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        academicYear: '2026/2027',
        name: 'SPMB Tahun Ajaran 2026/2027',
        startDate: '2026-05-01',
        endDate: '2026-07-15',
        isActive: true,
      }),
    });
    assert.equal(periodRes.status, 201);
    const period = (await periodRes.json()) as { id: string };

    const trackRes = await fetch(`${baseUrl}/api/v1/admin/ppdb/periods/${period.id}/tracks`, {
      method: 'POST',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: 'REGULER',
        nameId: 'Jalur Reguler',
        nameEn: 'Regular Track',
        quota: 120,
      }),
    });
    assert.equal(trackRes.status, 201);
    const track = (await trackRes.json()) as { id: string };

    const reqRes = await fetch(`${baseUrl}/api/v1/admin/ppdb/periods/${period.id}/requirements`, {
      method: 'POST',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: 'KK',
        labelId: 'Kartu Keluarga',
        labelEn: 'Family Card',
        isRequired: true,
      }),
    });
    assert.equal(reqRes.status, 201);

    const openOverviewRes = await fetch(`${baseUrl}/api/v1/public/ppdb/overview?locale=id`);
    assert.equal(openOverviewRes.status, 200);
    const openOverview = (await openOverviewRes.json()) as {
      isOpen: boolean;
      tracks: unknown[];
      requirements: unknown[];
      studyPrograms: unknown[];
    };
    assert.equal(openOverview.isOpen, true);
    assert.equal(openOverview.tracks.length, 1);
    assert.equal(openOverview.requirements.length, 1);

    // 5. Public Registration + Encrypted NIK verification + Duplicate NIK 409 check
    // Also intentionally use formula-like originSchool to verify CSV injection neutralization later!
    const rawNik = '3515080101090042';
    const regPayload = {
      periodId: period.id,
      trackId: track.id,
      studyProgramId: programId,
      fullName: 'Raka Pratama',
      nik: rawNik,
      nisn: '0091234567',
      birthPlace: 'Sidoarjo',
      birthDate: '2010-05-14',
      gender: 'L',
      originSchool: '=SMPN 1 Krian',
      phone: '081234567890',
      email: 'raka@example.test',
      address: {
        street: 'Jl. Raya Krian No. 10',
        city: 'Sidoarjo',
        province: 'Jawa Timur',
      },
      guardian: {
        relationType: 'AYAH',
        fullName: 'Hendra Pratama',
        phone: '081298765432',
        occupation: 'Wiraswasta',
      },
    };

    const regRes = await fetch(`${baseUrl}/api/v1/public/ppdb/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(regPayload),
    });
    assert.equal(regRes.status, 201);
    const receipt = (await regRes.json()) as {
      applicationId: string;
      registrationNumber: string;
      accessCode: string;
      status: string;
    };
    assert.equal(receipt.status, 'SUBMITTED');
    assert.match(receipt.registrationNumber, /^SPMB-2026-/);

    // Verify DB stores AES-256-GCM ciphertext (never raw NIK)
    const dbApplicant = await db.query<{ nik_encrypted: string; nik_hash: string }>(
      'SELECT nik_encrypted, nik_hash FROM applicants LIMIT 1'
    );
    assert.equal(dbApplicant.rows[0].nik_encrypted.includes(rawNik), false);
    assert.equal(dbApplicant.rows[0].nik_encrypted.startsWith('v1:'), true);
    assert.equal(dbApplicant.rows[0].nik_hash.length, 64);

    // Duplicate NIK in same period must return 409
    const dupRes = await fetch(`${baseUrl}/api/v1/public/ppdb/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(regPayload),
    });
    assert.equal(dupRes.status, 409);

    // 6. Private Applicant Document Upload: reject spoofed HTML, accept valid PDF, ensure NO public leak
    const badDocFd = new FormData();
    badDocFd.append('registrationNumber', receipt.registrationNumber);
    badDocFd.append('accessCode', receipt.accessCode);
    badDocFd.append('requirementCode', 'KK');
    badDocFd.append('file', new Blob([SPOOFED_HTML], { type: 'application/pdf' }), 'fake.pdf');
    const badDocRes = await fetch(`${baseUrl}/api/v1/public/ppdb/documents`, {
      method: 'POST',
      body: badDocFd,
    });
    assert.equal(badDocRes.status, 400);

    const goodDocFd = new FormData();
    goodDocFd.append('registrationNumber', receipt.registrationNumber);
    goodDocFd.append('accessCode', receipt.accessCode);
    goodDocFd.append('requirementCode', 'KK');
    goodDocFd.append('file', new Blob([VALID_PDF], { type: 'application/pdf' }), 'kartu-keluarga.pdf');
    const goodDocRes = await fetch(`${baseUrl}/api/v1/public/ppdb/documents`, {
      method: 'POST',
      body: goodDocFd,
    });
    assert.equal(goodDocRes.status, 201);
    const uploadedDoc = (await goodDocRes.json()) as { id: string; mediaAssetId: string };

    // Probe public media endpoint -> MUST return 404 for PRIVATE applicant file!
    const leakProbe = await fetch(`${baseUrl}/api/v1/media/${uploadedDoc.mediaAssetId}`);
    assert.equal(leakProbe.status, 404);

    // 7. Privacy-Safe Public Status Check: wrong code -> 404; valid code -> masked name & no raw NIK
    const wrongStatusRes = await fetch(`${baseUrl}/api/v1/public/ppdb/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        registrationNumber: receipt.registrationNumber,
        accessCode: 'WRONGCOD',
      }),
    });
    assert.equal(wrongStatusRes.status, 404);

    const statusRes = await fetch(`${baseUrl}/api/v1/public/ppdb/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        registrationNumber: receipt.registrationNumber,
        accessCode: receipt.accessCode,
      }),
    });
    assert.equal(statusRes.status, 200);
    const statusText = await statusRes.text();
    assert.equal(statusText.includes(rawNik), false);
    assert.equal(statusText.includes('Raka Pratama'), false);
    const statusBody = JSON.parse(statusText) as {
      maskedApplicantName: string;
      status: string;
      documents: Array<{ requirementCode: string; verificationStatus: string }>;
    };
    assert.equal(statusBody.maskedApplicantName, 'R*** P*****');
    assert.equal(statusBody.status, 'SUBMITTED');
    assert.equal(statusBody.documents[0].requirementCode, 'KK');

    // 8. Admin Verification Flow: private download, approve doc, update status -> ACCEPTED, CSV export
    const detailRes = await fetch(`${baseUrl}/api/v1/admin/ppdb/applications/${receipt.applicationId}`, {
      headers: adminHeaders,
    });
    assert.equal(detailRes.status, 200);
    const detail = (await detailRes.json()) as {
      applicant: { nikMasked: string };
      documents: Array<{ id: string }>;
    };
    assert.equal(detail.applicant.nikMasked, '************0042');

    const dlRes = await fetch(
      `${baseUrl}/api/v1/admin/ppdb/applications/${receipt.applicationId}/documents/${uploadedDoc.id}/download`,
      { headers: adminHeaders }
    );
    assert.equal(dlRes.status, 200);
    const dlBuf = Buffer.from(await dlRes.arrayBuffer());
    assert.equal(dlBuf.subarray(0, 4).toString('ascii'), '%PDF');

    const verifyDocRes = await fetch(
      `${baseUrl}/api/v1/admin/ppdb/applications/${receipt.applicationId}/documents/${uploadedDoc.id}`,
      {
        method: 'PATCH',
        headers: { ...adminHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          verificationStatus: 'APPROVED',
          reviewerNote: 'Kartu Keluarga jelas dan valid.',
        }),
      }
    );
    assert.equal(verifyDocRes.status, 200);

    const acceptRes = await fetch(
      `${baseUrl}/api/v1/admin/ppdb/applications/${receipt.applicationId}/status`,
      {
        method: 'PATCH',
        headers: { ...adminHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: 'ACCEPTED',
          note: 'Selamat, berkas lengkap dan Anda dinyatakan diterima.',
        }),
      }
    );
    assert.equal(acceptRes.status, 200);

    // Public status reflects ACCEPTED & approved document
    const updatedStatusRes = await fetch(`${baseUrl}/api/v1/public/ppdb/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        registrationNumber: receipt.registrationNumber,
        accessCode: receipt.accessCode,
      }),
    });
    assert.equal(updatedStatusRes.status, 200);
    const updatedStatus = (await updatedStatusRes.json()) as {
      status: string;
      documents: Array<{ verificationStatus: string }>;
      statusHistory: Array<{ toStatus: string; note: string | null }>;
    };
    assert.equal(updatedStatus.status, 'ACCEPTED');
    assert.equal(updatedStatus.documents[0].verificationStatus, 'APPROVED');
    assert.equal(updatedStatus.statusHistory[0].toStatus, 'ACCEPTED');

    // Safe CSV Export: formula-injection neutralized ('=SMPN 1 Krian) & NIK masked (no raw NIK)
    const csvRes = await fetch(`${baseUrl}/api/v1/admin/ppdb/export.csv`, {
      headers: adminHeaders,
    });
    assert.equal(csvRes.status, 200);
    const csvText = await csvRes.text();
    assert.equal(csvText.includes(rawNik), false);
    assert.equal(csvText.includes('************0042'), true);
    assert.equal(csvText.includes('"\'=SMPN 1 Krian"'), true);

    // Audit logs must never contain raw NIK or accessCode
    const auditRows = await db.query<{ metadata: unknown }>('SELECT metadata FROM audit_logs');
    const serializedAudits = JSON.stringify(auditRows.rows);
    assert.equal(serializedAudits.includes(rawNik), false);
    assert.equal(serializedAudits.includes(receipt.accessCode), false);
  } finally {
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await db.close();
    await fs.rm(tmpStorage, { recursive: true, force: true });
  }
});
