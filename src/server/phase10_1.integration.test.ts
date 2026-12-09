import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import sharp from 'sharp';
import { normalizeHeroFocalPoint, resolveHeroObjectPosition } from '../shared/phase101Types';
import { createApiApp } from './app';
import { loadConfig } from './config/env';
import { createDbClient } from './db/client';
import { runMigrations } from './db/migrator';
import { seedDatabase } from './db/seed';

function extractCookie(setCookieHeader: string | null): string {
  assert.ok(setCookieHeader, 'Expected Set-Cookie header');
  return setCookieHeader.split(';')[0];
}

test('Phase 10.1: Dynamic Branding, Logo/Auto-Favicon, Hero Carousel, Hierarchical Navigation, External Apps & Commercial Customization', async () => {
  const tmpStorage = await fs.mkdtemp(path.join(os.tmpdir(), 'zenpro-p101-storage-'));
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
    // 1. First-run bootstrap with commercial initialSchool customization
    const setupRes = await fetch(`${baseUrl}/api/v1/auth/bootstrap`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Super Admin Nusantara',
        email: 'admin@smanusantara.test',
        password: 'Nusantara#2026Strong!',
        initialSchool: {
          schoolName: 'SMA Harapan Nusantara',
          shortName: 'SMANUS',
          npsn: '20512345',
          educationLevel: 'SMA',
          schoolStatus: 'NEGERI',
          city: 'Surabaya',
          province: 'Jawa Timur',
          principalName: 'Drs. Budi Santoso, M.Pd.',
          phone: '(031) 5550199',
          email: 'info@smanusantara.test',
          taglineId: 'Unggul dalam Prestasi dan Karakter',
          primaryColor: '#0F2942',
          accentColor: '#2563EB',
        },
      }),
    });
    assert.equal(setupRes.status, 201);
    const adminCookie = extractCookie(setupRes.headers.get('set-cookie'));
    const setupBody = (await setupRes.json()) as { csrfToken: string };
    const adminHeaders = { Cookie: adminCookie, 'X-CSRF-Token': setupBody.csrfToken };

    // Re-running seedDatabase MUST NOT overwrite or duplicate the customized school!
    await seedDatabase(db, config);
    const schoolCount = await db.query<{ c: string }>('SELECT COUNT(*)::text AS c FROM school_settings');
    assert.equal(Number(schoolCount.rows[0].c), 1);

    const publicIdAfterSeed = await fetch(`${baseUrl}/api/v1/public/identity`);
    assert.equal(publicIdAfterSeed.status, 200);
    const pubData1 = (await publicIdAfterSeed.json()) as {
      school: {
        schoolName: string;
        npsn: string;
        schoolStatus: string;
        setupCompleted: boolean;
      };
      website: {
        primaryColor: string;
        accentColor: string;
      };
    };
    assert.equal(pubData1.school.schoolName, 'SMA Harapan Nusantara');
    assert.equal(pubData1.school.npsn, '20512345');
    assert.equal(pubData1.school.schoolStatus, 'NEGERI');
    assert.equal(pubData1.website.primaryColor, '#0F2942');
    assert.equal(pubData1.website.accentColor, '#2563EB');
    assert.equal(pubData1.school.setupCompleted, true);

    // 2. Extended Identity PATCH
    const patchIdRes = await fetch(`${baseUrl}/api/v1/admin/school-identity`, {
      method: 'PATCH',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        schoolName: 'SMA Harapan Nusantara',
        shortName: 'SMAHN',
        npsn: '20512345',
        educationLevel: 'SMA',
        schoolStatus: 'NEGERI',
        city: 'Surabaya',
        province: 'Jawa Timur',
        country: 'Indonesia',
        rtRw: 'RT 03 / RW 07',
        village: 'Gubeng',
        whatsappPrimary: '+6281234567890',
        establishedYear: 1998,
        foundationName: 'Dinas Pendidikan Provinsi Jawa Timur',
        footerNoteId: 'Portal resmi informasi akademik dan layanan publik SMA Harapan Nusantara.',
        footerNoteEn: 'Official academic and public service portal of SMA Harapan Nusantara.',
        schoolCopyright: '© 2026 SMA Harapan Nusantara Surabaya',
        primaryColor: '#0B1F3A',
        accentColor: '#1D4ED8',
      }),
    });
    assert.equal(patchIdRes.status, 200);
    const pubIdAfterPatch = (await (await fetch(`${baseUrl}/api/v1/public/identity`)).json()) as {
      school: { shortName: string; establishedYear: number; rtRw: string; foundationName: string };
      website: { footerNoteId: string; schoolCopyright: string };
    };
    assert.equal(pubIdAfterPatch.school.shortName, 'SMAHN');
    assert.equal(pubIdAfterPatch.school.establishedYear, 1998);
    assert.equal(pubIdAfterPatch.school.rtRw, 'RT 03 / RW 07');
    assert.equal(pubIdAfterPatch.website.schoolCopyright, '© 2026 SMA Harapan Nusantara Surabaya');

    // 3. Logo Upload + Auto-Generated 128x128 Square PNG Favicon + Security + Media-In-Use Protection
    const wideLogoPng = await sharp({
      create: { width: 320, height: 160, channels: 4, background: { r: 29, g: 78, b: 216, alpha: 1 } },
    })
      .png()
      .toBuffer();

    const logoForm = new FormData();
    logoForm.append('file', new Blob([new Uint8Array(wideLogoPng)], { type: 'image/png' }), 'school-logo.png');

    const uploadLogoRes = await fetch(`${baseUrl}/api/v1/admin/branding/logo`, {
      method: 'POST',
      headers: adminHeaders,
      body: logoForm,
    });
    assert.equal(uploadLogoRes.status, 201);
    const logoJson = (await uploadLogoRes.json()) as {
      branding: {
        logoAssetId: string;
        logoUrl: string;
        autoFaviconAssetId: string;
        faviconAssetId: string;
        faviconUrl: string;
        useCustomFavicon: boolean;
      };
    };
    assert.ok(logoJson.branding.logoAssetId);
    assert.ok(logoJson.branding.autoFaviconAssetId);
    assert.equal(logoJson.branding.faviconAssetId, logoJson.branding.autoFaviconAssetId);
    assert.equal(logoJson.branding.useCustomFavicon, false);
    assert.ok(logoJson.branding.faviconUrl.includes('?v='));

    // Verify generated favicon binary is an actual 128x128 PNG
    const favFetch = await fetch(`${baseUrl}${logoJson.branding.faviconUrl}`);
    assert.equal(favFetch.status, 200);
    const favBuf = Buffer.from(await favFetch.arrayBuffer());
    const favMeta = await sharp(favBuf).metadata();
    assert.equal(favMeta.format, 'png');
    assert.equal(favMeta.width, 128);
    assert.equal(favMeta.height, 128);

    // Reject spoofed SVG pretending to be PNG
    const spoofForm = new FormData();
    spoofForm.append(
      'file',
      new Blob(['<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'], { type: 'image/png' }),
      'evil.png'
    );
    const spoofRes = await fetch(`${baseUrl}/api/v1/admin/branding/logo`, {
      method: 'POST',
      headers: adminHeaders,
      body: spoofForm,
    });
    assert.equal(spoofRes.status, 400);

    // Media deletion protection: active logo MUST return 409 MEDIA_IN_USE
    const delActiveLogo = await fetch(`${baseUrl}/api/v1/admin/media/${logoJson.branding.logoAssetId}`, {
      method: 'DELETE',
      headers: adminHeaders,
    });
    assert.equal(delActiveLogo.status, 409);
    const delLogoErr = (await delActiveLogo.json()) as { error: { code: string; details?: { usages: string[] } } };
    assert.equal(delLogoErr.error.code, 'MEDIA_IN_USE');

    // Upload custom favicon override + verify revert back to auto favicon
    const customFavWebp = await sharp({
      create: { width: 100, height: 100, channels: 4, background: { r: 11, g: 31, b: 58, alpha: 1 } },
    })
      .webp()
      .toBuffer();
    const customFavForm = new FormData();
    customFavForm.append('file', new Blob([new Uint8Array(customFavWebp)], { type: 'image/webp' }), 'custom-fav.webp');
    const customFavRes = await fetch(`${baseUrl}/api/v1/admin/branding/favicon/custom`, {
      method: 'POST',
      headers: adminHeaders,
      body: customFavForm,
    });
    assert.equal(customFavRes.status, 201);
    const customFavJson = (await customFavRes.json()) as {
      branding: { useCustomFavicon: boolean; faviconAssetId: string; customFaviconAssetId: string };
    };
    assert.equal(customFavJson.branding.useCustomFavicon, true);
    assert.equal(customFavJson.branding.faviconAssetId, customFavJson.branding.customFaviconAssetId);

    const revertFavRes = await fetch(`${baseUrl}/api/v1/admin/branding/favicon/custom`, {
      method: 'DELETE',
      headers: adminHeaders,
    });
    assert.equal(revertFavRes.status, 200);
    const revertFavJson = (await revertFavRes.json()) as {
      branding: { useCustomFavicon: boolean; faviconAssetId: string; autoFaviconAssetId: string };
    };
    assert.equal(revertFavJson.branding.useCustomFavicon, false);
    assert.equal(revertFavJson.branding.faviconAssetId, revertFavJson.branding.autoFaviconAssetId);

    // Upload a public image to Media Library and select it as logo + also use for hero slide
    const heroImgJpg = await sharp({
      create: { width: 1280, height: 720, channels: 3, background: { r: 15, g: 41, b: 66 } },
    })
      .jpeg()
      .toBuffer();
    const mediaForm = new FormData();
    mediaForm.append('file', new Blob([new Uint8Array(heroImgJpg)], { type: 'image/jpeg' }), 'campus-hero.jpg');
    mediaForm.append('visibility', 'PUBLIC');
    const mediaUploadRes = await fetch(`${baseUrl}/api/v1/admin/media/upload`, {
      method: 'POST',
      headers: adminHeaders,
      body: mediaForm,
    });
    assert.equal(mediaUploadRes.status, 201);
    const uploadedMedia = (await mediaUploadRes.json()) as { item?: { id: string }; media?: { id: string } };
    const uploadedMediaId = uploadedMedia.item?.id || uploadedMedia.media?.id || '';
    assert.ok(uploadedMediaId);

    const selectLibRes = await fetch(`${baseUrl}/api/v1/admin/branding/logo/select`, {
      method: 'PUT',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ mediaAssetId: uploadedMediaId }),
    });
    assert.equal(selectLibRes.status, 200);
    const selectedJson = (await selectLibRes.json()) as { branding: { logoAssetId: string } };
    assert.equal(selectedJson.branding.logoAssetId, uploadedMediaId);

    // Reset logo clears logo_asset_id
    const resetLogoRes = await fetch(`${baseUrl}/api/v1/admin/branding/logo`, {
      method: 'DELETE',
      headers: adminHeaders,
    });
    assert.equal(resetLogoRes.status, 200);
    const resetJson = (await resetLogoRes.json()) as { branding: { logoAssetId: string | null } };
    assert.equal(resetJson.branding.logoAssetId, null);

    // 4. Hero Carousel CRUD, Unsafe URL Rejection, Media Protection & Public Delivery
    const badSlideRes = await fetch(`${baseUrl}/api/v1/admin/hero-slides`, {
      method: 'POST',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        titleId: 'Slide Berbahaya',
        ctaUrl: 'javascript:alert(1)',
      }),
    });
    assert.equal(badSlideRes.status, 400);

    // Phase 10.1A: Verify focal point helpers & invalid focalPoint rejection
    assert.equal(normalizeHeroFocalPoint(undefined), 'center');
    assert.equal(normalizeHeroFocalPoint('unknown'), 'center');
    assert.equal(resolveHeroObjectPosition('center'), 'center center');
    assert.equal(resolveHeroObjectPosition('left'), 'left center');
    assert.equal(resolveHeroObjectPosition('right'), 'right center');
    assert.equal(resolveHeroObjectPosition('top'), 'center top');
    assert.equal(resolveHeroObjectPosition('bottom'), 'center bottom');

    const badFocalRes = await fetch(`${baseUrl}/api/v1/admin/hero-slides`, {
      method: 'POST',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        titleId: 'Slide Focal Invalid',
        focalPoint: 'diagonal',
      }),
    });
    assert.equal(badFocalRes.status, 400);

    const slide1Res = await fetch(`${baseUrl}/api/v1/admin/hero-slides`, {
      method: 'POST',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mediaId: uploadedMediaId,
        titleId: 'Selamat Datang di SMA Harapan Nusantara',
        titleEn: 'Welcome to SMA Harapan Nusantara',
        descriptionId: 'Mewujudkan lulusan unggul dan berkarakter.',
        descriptionEn: 'Shaping excellent graduates with integrity.',
        ctaLabelId: 'Daftar PPDB',
        ctaLabelEn: 'Apply Now',
        ctaUrl: '/id/ppdb',
        focalPoint: 'top',
        isActive: true,
      }),
    });
    assert.equal(slide1Res.status, 201);
    const slide1 = (await slide1Res.json()) as { item: { id: string; focalPoint: string } };
    assert.equal(slide1.item.focalPoint, 'top');

    // Update focalPoint via PATCH
    const patchFocalRes = await fetch(`${baseUrl}/api/v1/admin/hero-slides/${slide1.item.id}`, {
      method: 'PATCH',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ focalPoint: 'right' }),
    });
    assert.equal(patchFocalRes.status, 200);
    const patchedSlide1 = (await patchFocalRes.json()) as { item: { focalPoint: string } };
    assert.equal(patchedSlide1.item.focalPoint, 'right');

    // Media used by hero slide must be protected against deletion (409)
    const delHeroMediaRes = await fetch(`${baseUrl}/api/v1/admin/media/${uploadedMediaId}`, {
      method: 'DELETE',
      headers: adminHeaders,
    });
    assert.equal(delHeroMediaRes.status, 409);

    // Legacy-compatible slide without explicit focalPoint defaults to 'center'
    const slide2Res = await fetch(`${baseUrl}/api/v1/admin/hero-slides`, {
      method: 'POST',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        titleId: 'Slide Kedua Nonaktif',
        isActive: false,
      }),
    });
    assert.equal(slide2Res.status, 201);
    const slide2 = (await slide2Res.json()) as { item: { id: string; focalPoint: string } };
    assert.equal(slide2.item.focalPoint, 'center');

    const reorderSlidesRes = await fetch(`${baseUrl}/api/v1/admin/hero-slides/reorder`, {
      method: 'POST',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderedIds: [slide2.item.id, slide1.item.id] }),
    });
    assert.equal(reorderSlidesRes.status, 200);

    // 5. Dynamic Navigation Hierarchy & Security Validation
    const menusRes = await fetch(`${baseUrl}/api/v1/admin/menus`, { headers: adminHeaders });
    assert.equal(menusRes.status, 200);
    const menusJson = (await menusRes.json()) as { items: Array<{ id: string; code: string }> };
    const headerMenu = menusJson.items.find((m) => m.code === 'HEADER_MAIN');
    assert.ok(headerMenu);

    // Reject http:// and javascript: URLs
    const badNavHttp = await fetch(`${baseUrl}/api/v1/admin/menus/${headerMenu.id}/items`, {
      method: 'POST',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ labelId: 'Tidak Aman', slugPath: 'http://example.com' }),
    });
    assert.equal(badNavHttp.status, 400);

    const badNavJs = await fetch(`${baseUrl}/api/v1/admin/menus/${headerMenu.id}/items`, {
      method: 'POST',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ labelId: 'XSS', slugPath: 'javascript:alert(1)' }),
    });
    assert.equal(badNavJs.status, 400);

    // Create Parent + Child submenu (depth 1)
    const parentNavRes = await fetch(`${baseUrl}/api/v1/admin/menus/${headerMenu.id}/items`, {
      method: 'POST',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        labelId: 'Layanan Digital',
        labelEn: 'Digital Services',
        slugPath: '/id/akademik',
      }),
    });
    assert.equal(parentNavRes.status, 201);
    const parentNav = (await parentNavRes.json()) as { id: string };

    const childNavRes = await fetch(`${baseUrl}/api/v1/admin/menus/${headerMenu.id}/items`, {
      method: 'POST',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        labelId: 'E-Learning Sekolah',
        labelEn: 'School E-Learning',
        slugPath: 'https://elearning.smanusantara.test',
        parentId: parentNav.id,
        targetBlank: true,
      }),
    });
    assert.equal(childNavRes.status, 201);
    const childNav = (await childNavRes.json()) as { id: string };

    // Depth-2 submenu MUST be rejected
    const depth2Res = await fetch(`${baseUrl}/api/v1/admin/menus/${headerMenu.id}/items`, {
      method: 'POST',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        labelId: 'Sub-Submenu',
        slugPath: '/id/profil',
        parentId: childNav.id,
      }),
    });
    assert.equal(depth2Res.status, 400);

    // Self-parent circular reference MUST be rejected
    const selfCycleRes = await fetch(`${baseUrl}/api/v1/admin/menus/items/${parentNav.id}`, {
      method: 'PATCH',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ parentId: parentNav.id }),
    });
    assert.equal(selfCycleRes.status, 400);

    // 6. External Application Links CRUD + Strict HTTPS + Public CMS Bundle + RBAC
    const badAppHttp = await fetch(`${baseUrl}/api/v1/admin/external-apps`, {
      method: 'POST',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nameId: 'Portal HTTP',
        appUrl: 'http://elearning.smanusantara.test',
        placement: 'HOMEPAGE',
      }),
    });
    assert.equal(badAppHttp.status, 400);

    const badAppCreds = await fetch(`${baseUrl}/api/v1/admin/external-apps`, {
      method: 'POST',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nameId: 'Portal Creds',
        appUrl: 'https://user:secret@elearning.smanusantara.test',
        placement: 'HOMEPAGE',
      }),
    });
    assert.equal(badAppCreds.status, 400);

    const app1Res = await fetch(`${baseUrl}/api/v1/admin/external-apps`, {
      method: 'POST',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nameId: 'E-Learning',
        nameEn: 'E-Learning Portal',
        descriptionId: 'Akses kelas daring dan tugas siswa.',
        descriptionEn: 'Access online classrooms and student assignments.',
        appUrl: 'https://elearning.smanusantara.test',
        iconKey: 'laptop',
        buttonColor: '#1D4ED8',
        placement: 'HOMEPAGE',
        isActive: true,
        openInNewTab: true,
      }),
    });
    assert.equal(app1Res.status, 201);
    const app1 = (await app1Res.json()) as { item: { id: string } };

    const app2Res = await fetch(`${baseUrl}/api/v1/admin/external-apps`, {
      method: 'POST',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nameId: 'E-Rapor Nonaktif',
        appUrl: 'https://erapor.smanusantara.test',
        iconKey: 'file-spreadsheet',
        placement: 'DROPDOWN',
        isActive: false,
      }),
    });
    assert.equal(app2Res.status, 201);

    // Public CMS bundle reflects active hero slide, hierarchical navigation tree, and active external app only
    const publicCmsRes = await fetch(`${baseUrl}/api/v1/public/cms?locale=id`);
    assert.equal(publicCmsRes.status, 200);
    const publicCms = (await publicCmsRes.json()) as {
      heroSlides: Array<{ id: string; title: string; focalPoint: string }>;
      externalApps: Array<{ id: string; name: string; appUrl: string }>;
      navigation: { header: Array<{ id: string; label: string; children: Array<{ id: string; label: string }> }> };
    };
    assert.equal(publicCms.heroSlides.length, 1);
    assert.equal(publicCms.heroSlides[0].id, slide1.item.id);
    assert.equal(publicCms.heroSlides[0].focalPoint, 'right');
    assert.equal(publicCms.externalApps.length, 1);
    assert.equal(publicCms.externalApps[0].id, app1.item.id);

    const parentInTree = publicCms.navigation.header.find((n) => n.id === parentNav.id);
    assert.ok(parentInTree);
    assert.equal(parentInTree.children.length, 1);
    assert.equal(parentInTree.children[0].id, childNav.id);

    // RBAC Enforcement: CONTRIBUTOR user must receive 403 on Hero Slides and External Apps writes
    const createStaffRes = await fetch(`${baseUrl}/api/v1/admin/users`, {
      method: 'POST',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Kontributor Tanpa Akses Branding',
        email: 'guru@smanusantara.test',
        password: 'Guru#2026StrongPass!',
        roles: ['CONTRIBUTOR'],
      }),
    });
    assert.equal(createStaffRes.status, 201);

    const staffLogin = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'guru@smanusantara.test',
        password: 'Guru#2026StrongPass!',
      }),
    });
    assert.equal(staffLogin.status, 200);
    const staffCookie = extractCookie(staffLogin.headers.get('set-cookie'));
    const staffBody = (await staffLogin.json()) as { csrfToken: string };
    const staffHeaders = { Cookie: staffCookie, 'X-CSRF-Token': staffBody.csrfToken };

    const forbiddenApp = await fetch(`${baseUrl}/api/v1/admin/external-apps`, {
      method: 'POST',
      headers: { ...staffHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nameId: 'Unauthorized',
        appUrl: 'https://unauth.smanusantara.test',
        placement: 'HOMEPAGE',
      }),
    });
    assert.equal(forbiddenApp.status, 403);

    const forbiddenHero = await fetch(`${baseUrl}/api/v1/admin/hero-slides`, {
      method: 'POST',
      headers: { ...staffHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ titleId: 'Unauthorized Slide' }),
    });
    assert.equal(forbiddenHero.status, 403);

    // 7. Audit log verification for Phase 10.1 actions
    const auditRes = await db.query<{ action: string }>(
      `SELECT DISTINCT action FROM audit_logs WHERE action IN (
         'school.logo.upload',
         'school.favicon.upload_custom',
         'school.favicon.revert_auto',
         'hero_slide.create',
         'external_app.create',
         'menus.item.create',
         'school_settings.update'
       )`
    );
    const actions = new Set(auditRes.rows.map((r) => r.action));
    for (const expectedAction of [
      'school.logo.upload',
      'school.favicon.upload_custom',
      'school.favicon.revert_auto',
      'hero_slide.create',
      'external_app.create',
      'menus.item.create',
      'school_settings.update',
    ]) {
      assert.ok(actions.has(expectedAction), `Expected audit action "${expectedAction}" to be recorded`);
    }
  } finally {
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await db.close();
    await fs.rm(tmpStorage, { recursive: true, force: true });
  }
});
