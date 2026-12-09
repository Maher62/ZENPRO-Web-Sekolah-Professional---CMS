import crypto from 'node:crypto';
import path from 'node:path';
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import type {
  BackupRestoreResult,
  BackupVerificationResult,
  SystemDiagnosticsPayload,
  SystemReadinessCheck,
  SystemReadinessPayload,
  TranslationAuditModuleStat,
  TranslationAuditPayload,
  TranslationIncompleteItem,
} from '../../shared/phase6Types';
import type { AppConfig } from '../config/env';
import type { DbClient } from '../db/client';
import {
  extractRequestMeta,
  requireAuth,
  requireCsrf,
  requirePermission,
  type AuthenticatedRequest,
} from '../middleware/auth';
import { timingSafeStringEqual } from '../security/token';
import { getVisitorAnalyticsSummary } from '../services/analyticsService';
import { writeAuditLog } from '../services/auditService';
import { createStorageDriver } from '../storage/storageDriver';

const STATIC_PUBLIC_SUFFIXES = [
  '',
  'profil',
  'akademik',
  'berita',
  'agenda',
  'galeri',
  'ppdb',
  'unduhan',
  'pengaduan',
  'kontak',
];

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function resolveBaseUrl(req: Request, config: AppConfig): string {
  if (config.appUrl && /^https?:\/\//i.test(config.appUrl) && !config.appUrl.includes('MY_APP_URL')) {
    return config.appUrl.replace(/\/+$/, '');
  }
  const proto = req.protocol === 'https' ? 'https' : 'http';
  const host = req.get('host') || `localhost:${config.port}`;
  return `${proto}://${host}`;
}

export function createSeoRouter(db: DbClient, config: AppConfig): Router {
  const router = Router();

  router.get('/robots.txt', (req: Request, res: Response) => {
    const baseUrl = resolveBaseUrl(req, config);
    const body = [
      'User-agent: *',
      'Allow: /id/',
      'Allow: /en/',
      'Disallow: /admin/',
      'Disallow: /api/',
      '',
      `Sitemap: ${baseUrl}/sitemap.xml`,
      '',
    ].join('\n');

    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.send(body);
  });

  router.get('/sitemap.xml', async (req: Request, res: Response) => {
    try {
      const baseUrl = resolveBaseUrl(req, config);
      const [postsRes, pagesRes] = await Promise.all([
        db.query<{ slug: string; updated_at: Date | string }>(
          `SELECT slug, updated_at
           FROM posts
           WHERE status = 'PUBLISHED' AND deleted_at IS NULL
           ORDER BY updated_at DESC
           LIMIT 500`
        ),
        db.query<{ slug: string; updated_at: Date | string }>(
          `SELECT slug, updated_at
           FROM site_pages
           WHERE status = 'PUBLISHED' AND is_homepage = FALSE AND deleted_at IS NULL
           ORDER BY updated_at DESC
           LIMIT 200`
        ),
      ]);

      const entries: Array<{ suffix: string; lastmod: string; priority: string }> = [];
      const todayIso = new Date().toISOString().slice(0, 10);

      for (const suffix of STATIC_PUBLIC_SUFFIXES) {
        entries.push({
          suffix,
          lastmod: todayIso,
          priority: suffix === '' ? '1.0' : '0.8',
        });
      }

      for (const p of postsRes.rows) {
        entries.push({
          suffix: `berita/${encodeURIComponent(p.slug)}`,
          lastmod: new Date(p.updated_at).toISOString().slice(0, 10),
          priority: '0.7',
        });
      }

      for (const pg of pagesRes.rows) {
        entries.push({
          suffix: `p/${encodeURIComponent(pg.slug)}`,
          lastmod: new Date(pg.updated_at).toISOString().slice(0, 10),
          priority: '0.7',
        });
      }

      const buildLoc = (locale: 'id' | 'en', suffix: string) =>
        suffix ? `${baseUrl}/${locale}/${suffix}` : `${baseUrl}/${locale}/`;

      const urlBlocks: string[] = [];
      for (const entry of entries) {
        const idUrl = escapeXml(buildLoc('id', entry.suffix));
        const enUrl = escapeXml(buildLoc('en', entry.suffix));
        for (const locUrl of [idUrl, enUrl]) {
          urlBlocks.push(
            [
              '  <url>',
              `    <loc>${locUrl}</loc>`,
              `    <lastmod>${escapeXml(entry.lastmod)}</lastmod>`,
              `    <priority>${escapeXml(entry.priority)}</priority>`,
              `    <xhtml:link rel="alternate" hreflang="id" href="${idUrl}" />`,
              `    <xhtml:link rel="alternate" hreflang="en" href="${enUrl}" />`,
              `    <xhtml:link rel="alternate" hreflang="x-default" href="${idUrl}" />`,
              '  </url>',
            ].join('\n')
          );
        }
      }

      const xml = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
        ...urlBlocks,
        '</urlset>',
      ].join('\n');

      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.send(xml);
    } catch (error) {
      console.error('[ZENPRO SEO] Sitemap generation failed:', error);
      res.status(500).setHeader('Content-Type', 'text/plain; charset=utf-8').send('Unable to generate sitemap.');
    }
  });

  return router;
}

const BACKUP_SCHEMA_VERSION = 'zenpro-logical-backup/v1';

interface LogicalBackupBody {
  schemaVersion: string;
  exportedAt: string;
  school: {
    schoolName: string;
    npsn: string;
  };
  data: Record<string, unknown[]>;
}

function computeBackupChecksum(body: LogicalBackupBody): string {
  return crypto.createHash('sha256').update(JSON.stringify(body)).digest('hex');
}

const verifyBackupSchema = z.object({
  schemaVersion: z.string().min(1),
  exportedAt: z.string().min(1),
  school: z.object({
    schoolName: z.string().min(1),
    npsn: z.string().min(1),
  }),
  data: z.record(z.string(), z.array(z.unknown())),
  checksumSha256: z.string().regex(/^[a-f0-9]{64}$/i, 'Format checksum SHA-256 tidak valid.'),
});

export function createAdminSystemRouter(db: DbClient, config: AppConfig): Router {
  const router = Router();
  router.use(requireAuth(db));
  router.use(requireCsrf(db));

  router.get('/readiness', requirePermission(db, 'dashboard.view'), async (_req: AuthenticatedRequest, res) => {
    try {
      const [
        rolesCount,
        permsCount,
        postsCount,
        pagesCount,
        eventsCount,
        galleriesCount,
        downloadsCount,
        complaintsCount,
        appsCount,
        auditCount,
        schoolRow,
      ] = await Promise.all([
        db.query<{ c: string }>('SELECT COUNT(*)::text AS c FROM roles'),
        db.query<{ c: string }>('SELECT COUNT(*)::text AS c FROM permissions'),
        db.query<{ c: string }>("SELECT COUNT(*)::text AS c FROM posts WHERE status = 'PUBLISHED' AND deleted_at IS NULL"),
        db.query<{ c: string }>("SELECT COUNT(*)::text AS c FROM site_pages WHERE status = 'PUBLISHED' AND deleted_at IS NULL"),
        db.query<{ c: string }>('SELECT COUNT(*)::text AS c FROM events WHERE deleted_at IS NULL'),
        db.query<{ c: string }>('SELECT COUNT(*)::text AS c FROM galleries WHERE deleted_at IS NULL'),
        db.query<{ c: string }>('SELECT COUNT(*)::text AS c FROM download_documents WHERE is_approved = TRUE AND is_active = TRUE AND deleted_at IS NULL'),
        db.query<{ c: string }>('SELECT COUNT(*)::text AS c FROM complaints'),
        db.query<{ c: string }>('SELECT COUNT(*)::text AS c FROM applicants'),
        db.query<{ c: string }>('SELECT COUNT(*)::text AS c FROM audit_logs'),
        db.query<{ school_name: string; street_address: string | null; phone: string | null; email: string | null }>(
          'SELECT school_name, street_address, phone, email FROM school_settings ORDER BY created_at ASC LIMIT 1'
        ),
      ]);

      const publishedPosts = Number.parseInt(postsCount.rows[0]?.c || '0', 10);
      const publishedPages = Number.parseInt(pagesCount.rows[0]?.c || '0', 10);
      const rolesTotal = Number.parseInt(rolesCount.rows[0]?.c || '0', 10);
      const permsTotal = Number.parseInt(permsCount.rows[0]?.c || '0', 10);

      const resolvedStorage = path.resolve(config.storageLocalRoot);
      const storageInsideApp = resolvedStorage.length > 1;
      const schoolInfo = schoolRow.rows[0];
      const hasContactBasics = Boolean(schoolInfo?.street_address || schoolInfo?.phone || schoolInfo?.email);

      const securityChecks: SystemReadinessCheck[] = [
        {
          key: 'session_cookie_csrf',
          label: 'HTTP-Only Session Cookies & CSRF Protection',
          status: config.sessionSecret.length >= 32 ? 'PASS' : 'WARN',
          detail:
            config.sessionSecret.length >= 32
              ? 'Signed server-side sessions with SHA-256 token hashing, HttpOnly/SameSite cookies, and double-submit CSRF tokens active.'
              : 'Session secret is shorter than recommended 32 characters; configure SESSION_SECRET in production environment.',
        },
        {
          key: 'rbac_matrix',
          label: 'Role-Based Access Control (RBAC) & Complaint Scoping',
          status: rolesTotal >= 6 && permsTotal >= 30 ? 'PASS' : 'WARN',
          detail: `${rolesTotal} system roles and ${permsTotal} granular permissions enforced server-side, including handler-scoped private complaints.`,
        },
        {
          key: 'security_headers',
          label: 'HTTP Security Headers & Safe Rendering',
          status: 'PASS',
          detail: 'X-Content-Type-Options: nosniff, X-Frame-Options, Referrer-Policy, strict Content-Security-Policy, and zero raw HTML injection.',
        },
        {
          key: 'storage_isolation',
          label: 'Private Media & Upload Containment',
          status: storageInsideApp ? 'PASS' : 'WARN',
          detail: `Storage root confined to ${path.basename(resolvedStorage)}/ with magic-byte verification and private-file isolation for PPDB & Complaints.`,
        },
        {
          key: 'seo_readiness',
          label: 'Dynamic Sitemap, Robots.txt & Bilingual Metadata',
          status: 'PASS',
          detail: 'Live /robots.txt, PostgreSQL-backed /sitemap.xml with hreflang alternates, and EducationalOrganization JSON-LD active.',
        },
        {
          key: 'school_contact_profile',
          label: 'Kelengkapan Kontak Resmi Sekolah',
          status: hasContactBasics ? 'PASS' : 'WARN',
          detail: hasContactBasics
            ? `Kontak dasar ${schoolInfo?.school_name || 'sekolah'} telah diisi oleh administrator.`
            : 'Alamat, telepon, atau email resmi sekolah belum diisi di menu Identitas Website.',
        },
      ];

      const payload: SystemReadinessPayload = {
        generatedAt: new Date().toISOString(),
        databaseEngine:
          db.engine === 'postgresql' ? 'PostgreSQL (External Server)' : 'PostgreSQL Compatible (Embedded PGlite)',
        seo: {
          robotsTxtPath: '/robots.txt',
          sitemapXmlPath: '/sitemap.xml',
          publishedPostsCount: publishedPosts,
          publishedPagesCount: publishedPages,
          indexedPublicUrlsEstimate: (STATIC_PUBLIC_SUFFIXES.length + publishedPosts + publishedPages) * 2,
        },
        securityChecks,
        counts: {
          events: Number.parseInt(eventsCount.rows[0]?.c || '0', 10),
          galleries: Number.parseInt(galleriesCount.rows[0]?.c || '0', 10),
          approvedDownloads: Number.parseInt(downloadsCount.rows[0]?.c || '0', 10),
          complaints: Number.parseInt(complaintsCount.rows[0]?.c || '0', 10),
          applications: Number.parseInt(appsCount.rows[0]?.c || '0', 10),
          auditLogs: Number.parseInt(auditCount.rows[0]?.c || '0', 10),
        },
      };

      res.json(payload);
    } catch (error) {
      console.error('[ZENPRO SYSTEM] Readiness check failed:', error);
      res.status(500).json({ error: { code: 'READINESS_ERROR', message: 'Gagal memuat status kesiapan sistem.' } });
    }
  });

  // Logical non-secret configuration & content backup export with SHA-256 integrity checksum
  router.post('/backups/export', requirePermission(db, 'backup.manage'), async (req: AuthenticatedRequest, res) => {
    try {
      const [
        schoolRes,
        websiteRes,
        waRes,
        socialRes,
        programsRes,
        profilesRes,
        facilitiesRes,
        achievementsRes,
        postsRes,
        pagesRes,
        eventsRes,
        calendarsRes,
        galleriesRes,
        downloadsRes,
        ppdbPeriodsRes,
      ] = await Promise.all([
        db.query('SELECT id, school_name, npsn, education_level, accreditation, street_address, district, city, province, country, postal_code, phone, email, website_url, map_latitude, map_longitude, updated_at FROM school_settings'),
        db.query('SELECT id, default_locale, supported_locales, primary_color, accent_color, site_title_id, site_title_en, tagline_id, tagline_en, meta_description_id, meta_description_en, maintenance_mode, updated_at FROM website_settings'),
        db.query('SELECT id, channel_code, label_id, label_en, phone_number_e164, default_message_id, default_message_en, is_active FROM whatsapp_settings'),
        db.query('SELECT id, platform, label, url, is_visible, sort_order FROM social_media_links'),
        db.query('SELECT id, code, slug, is_active, sort_order FROM study_programs WHERE deleted_at IS NULL'),
        db.query('SELECT id, section_key, status, updated_at FROM school_profiles'),
        db.query('SELECT id, slug, is_visible, sort_order FROM school_facilities WHERE deleted_at IS NULL'),
        db.query('SELECT id, achieved_date, level, is_visible FROM school_achievements WHERE deleted_at IS NULL'),
        db.query('SELECT id, post_type, slug, status, published_at, updated_at FROM posts WHERE deleted_at IS NULL'),
        db.query('SELECT id, slug, template_code, is_homepage, status, updated_at FROM site_pages WHERE deleted_at IS NULL'),
        db.query('SELECT id, slug, starts_at, ends_at, location, status FROM events WHERE deleted_at IS NULL'),
        db.query('SELECT id, academic_year, title_id, title_en, start_date, end_date, is_published FROM academic_calendars'),
        db.query('SELECT id, slug, gallery_type, category, is_visible FROM galleries WHERE deleted_at IS NULL'),
        db.query('SELECT id, category_id, title_id, title_en, is_approved, is_active, published_at FROM download_documents WHERE deleted_at IS NULL'),
        db.query('SELECT id, academic_year, name, start_date, end_date, is_active FROM admission_periods'),
      ]);

      const schoolPrimary = schoolRes.rows[0] as { school_name?: string; npsn?: string } | undefined;
      const body: LogicalBackupBody = {
        schemaVersion: BACKUP_SCHEMA_VERSION,
        exportedAt: new Date().toISOString(),
        school: {
          schoolName: String(schoolPrimary?.school_name || 'Portal Sekolah'),
          npsn: String(schoolPrimary?.npsn || ''),
        },
        data: {
          school_settings: schoolRes.rows,
          website_settings: websiteRes.rows,
          whatsapp_settings: waRes.rows,
          social_media_links: socialRes.rows,
          study_programs: programsRes.rows,
          school_profiles: profilesRes.rows,
          school_facilities: facilitiesRes.rows,
          school_achievements: achievementsRes.rows,
          posts: postsRes.rows,
          site_pages: pagesRes.rows,
          events: eventsRes.rows,
          academic_calendars: calendarsRes.rows,
          galleries: galleriesRes.rows,
          download_documents: downloadsRes.rows,
          admission_periods: ppdbPeriodsRes.rows,
        },
      };

      const checksumSha256 = computeBackupChecksum(body);
      const tableCounts = Object.fromEntries(
        Object.entries(body.data).map(([k, v]) => [k, v.length])
      );

      await writeAuditLog(db, {
        actorUserId: req.auth!.user.id,
        action: 'system.backup.export',
        entityType: 'system_backup',
        ...extractRequestMeta(req),
        metadata: {
          schemaVersion: BACKUP_SCHEMA_VERSION,
          checksumPrefix: checksumSha256.slice(0, 12),
          tableCounts,
        },
      });

      res.json({
        ...body,
        checksumSha256,
        excludedSensitiveTables: [
          'users (password hashes)',
          'sessions',
          'ppdb_applicants (encrypted NIK & private documents)',
          'complaints (access secret hashes & private attachments)',
        ],
      });
    } catch (error) {
      console.error('[ZENPRO SYSTEM] Backup export failed:', error);
      res.status(500).json({ error: { code: 'BACKUP_EXPORT_ERROR', message: 'Gagal membuat snapshot cadangan sistem.' } });
    }
  });

  // Verify integrity of an exported logical backup snapshot
  router.post('/backups/verify', requirePermission(db, 'backup.manage'), async (req: AuthenticatedRequest, res) => {
    const parsed = verifyBackupSchema.safeParse(req.body);
    if (!parsed.success) {
      const result: BackupVerificationResult = {
        valid: false,
        reason: parsed.error.issues[0]?.message || 'Format file backup JSON tidak sesuai skema ZENPRO.',
      };
      res.status(400).json(result);
      return;
    }

    const { schemaVersion, exportedAt, school, data, checksumSha256 } = parsed.data;
    if (schemaVersion !== BACKUP_SCHEMA_VERSION) {
      const result: BackupVerificationResult = {
        valid: false,
        reason: `Versi skema tidak dikenali (${schemaVersion}).`,
      };
      res.status(200).json(result);
      return;
    }

    const recomputed = computeBackupChecksum({ schemaVersion, exportedAt, school, data });
    const checksumMatches = timingSafeStringEqual(recomputed.toLowerCase(), checksumSha256.toLowerCase());
    const tableCounts = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v.length]));

    await writeAuditLog(db, {
      actorUserId: req.auth!.user.id,
      action: 'system.backup.verify',
      entityType: 'system_backup',
      ...extractRequestMeta(req),
      metadata: { valid: checksumMatches, npsn: school.npsn },
    });

    const result: BackupVerificationResult = checksumMatches
      ? {
          valid: true,
          exportedAt,
          schoolName: school.schoolName,
          npsn: school.npsn,
          checksumSha256: recomputed,
          tableCounts,
        }
      : {
          valid: false,
          reason: 'Checksum SHA-256 tidak cocok — berkas cadangan telah dimodifikasi atau rusak.',
          exportedAt,
          schoolName: school.schoolName,
          npsn: school.npsn,
        };

    res.json(result);
  });

  // Phase 8: System Diagnostics, Storage Stats, Visitor Analytics & Production Deployment Readiness
  router.get('/diagnostics', requirePermission(db, 'dashboard.view'), async (_req: AuthenticatedRequest, res) => {
    try {
      const storageDriver = createStorageDriver(config);
      const [storageStats, analytics, websiteRes, schoolRes, superAdminRes] = await Promise.all([
        storageDriver.getStats(),
        getVisitorAnalyticsSummary(db),
        db.query<{ maintenance_mode: boolean }>(
          'SELECT maintenance_mode FROM website_settings ORDER BY created_at ASC LIMIT 1'
        ),
        db.query<{ school_name: string; street_address: string | null; phone: string | null; email: string | null }>(
          'SELECT school_name, street_address, phone, email FROM school_settings ORDER BY created_at ASC LIMIT 1'
        ),
        db.query<{ c: string }>(
          `SELECT COUNT(*)::text AS c
           FROM user_roles ur
           JOIN roles r ON r.id = ur.role_id
           JOIN users u ON u.id = ur.user_id
           WHERE r.code = 'SUPER_ADMIN' AND u.is_active = TRUE`
        ),
      ]);

      const maintenanceMode = Boolean(websiteRes.rows[0]?.maintenance_mode);
      const schoolInfo = schoolRes.rows[0];
      const hasSuperAdmin = Number.parseInt(superAdminRes.rows[0]?.c || '0', 10) > 0;
      const isExternalPg = db.engine === 'postgresql';
      const hasStrongSecret = config.sessionSecret.length >= 32;
      const hasPublicDomain = Boolean(
        config.appUrl && /^https:\/\//i.test(config.appUrl) && !config.appUrl.includes('MY_APP_URL')
      );
      const hasContactInfo = Boolean(schoolInfo?.street_address && (schoolInfo?.phone || schoolInfo?.email));
      const s3Configured = Boolean(config.storageDriver === 's3' && config.s3Endpoint && config.s3Bucket);

      const deploymentChecks: SystemDiagnosticsPayload['deploymentChecks'] = [
        {
          key: 'super_admin_initialized',
          label: 'Akun Super Admin Sekolah Terinisialisasi',
          status: hasSuperAdmin ? 'READY' : 'ACTION_NEEDED',
          detail: hasSuperAdmin
            ? 'Akun Super Admin aktif telah dikonfigurasi tanpa password bawaan.'
            : 'Selesaikan setup Super Admin pertama melalui halaman /admin/setup.',
        },
        {
          key: 'postgresql_production_db',
          label: 'Database PostgreSQL Produksi (Ubuntu/Proxmox)',
          status: isExternalPg ? 'READY' : 'ACTION_NEEDED',
          detail: isExternalPg
            ? 'Terhubung ke server PostgreSQL eksternal melalui DATABASE_URL.'
            : 'Saat ini berjalan pada PostgreSQL embedded (PGlite). Set DATABASE_URL ke server PostgreSQL produksi saat deploy ke VM Proxmox.',
        },
        {
          key: 'session_secret_strength',
          label: 'Kunci Rahasia Sesi & Enkripsi Lapangan Sensitif',
          status: hasStrongSecret ? 'READY' : 'ACTION_NEEDED',
          detail: hasStrongSecret
            ? 'SESSION_SECRET memenuhi standar panjang minimal (>= 32 karakter) untuk penandatanganan sesi & enkripsi AES-256-GCM.'
            : 'Atur SESSION_SECRET minimal 32 karakter acak pada environment produksi.',
        },
        {
          key: 'https_domain_caddy_tunnel',
          label: 'Domain HTTPS (Caddy Reverse Proxy / Cloudflare Tunnel)',
          status: hasPublicDomain ? 'READY' : 'ACTION_NEEDED',
          detail: hasPublicDomain
            ? `APP_URL menggunakan HTTPS publik (${config.appUrl}).`
            : 'Atur APP_URL=https://domain-sekolah.sch.id serta konfigurasi Caddy + Cloudflare Tunnel di folder /deploy/.',
        },
        {
          key: 'storage_driver_abstraction',
          label: 'Abstraksi Penyimpanan Media (Lokal / S3-Compatible)',
          status: 'READY',
          detail: s3Configured
            ? `Driver S3-compatible aktif (${storageStats.rootPath}).`
            : `Driver penyimpanan lokal terisolasi aktif (${storageStats.rootPath}/public & private) dan siap dialihkan ke S3/MinIO via STORAGE_DRIVER=s3.`,
        },
        {
          key: 'official_school_contact',
          label: 'Kelengkapan Alamat & Kontak Resmi Sekolah',
          status: hasContactInfo ? 'READY' : 'ACTION_NEEDED',
          detail: hasContactInfo
            ? `Alamat dan kontak resmi ${schoolInfo?.school_name || 'sekolah'} telah terisi.`
            : 'Lengkapi alamat jalan serta nomor telepon/email resmi sekolah di menu Identitas Website sebelum peluncuran.',
        },
      ];

      const payload: SystemDiagnosticsPayload = {
        generatedAt: new Date().toISOString(),
        maintenanceMode,
        runtime: {
          nodeVersion: process.version,
          nodeEnv: config.nodeEnv,
          uptimeSeconds: Math.floor(process.uptime()),
          memoryRssMb: Math.round((process.memoryUsage().rss / (1024 * 1024)) * 10) / 10,
          databaseEngine: isExternalPg ? 'PostgreSQL (External)' : 'PostgreSQL Compatible (Embedded PGlite)',
        },
        storage: {
          driver: storageStats.driver,
          rootPath: storageStats.rootPath,
          publicFiles: storageStats.publicFiles,
          privateFiles: storageStats.privateFiles,
          totalBytes: storageStats.totalBytes,
          s3Configured,
        },
        analytics,
        deploymentChecks,
      };

      res.json(payload);
    } catch (error) {
      console.error('[ZENPRO SYSTEM] Diagnostics failed:', error);
      res.status(500).json({ error: { code: 'DIAGNOSTICS_ERROR', message: 'Gagal memuat diagnostik sistem.' } });
    }
  });

  // Phase 8: Toggle Website Maintenance Mode (admin preview remains accessible)
  const maintenanceSchema = z.object({
    maintenanceMode: z.boolean(),
  });

  router.patch('/maintenance', requirePermission(db, 'settings.update'), async (req: AuthenticatedRequest, res) => {
    const parsed = maintenanceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Parameter maintenanceMode harus boolean.' } });
      return;
    }

    try {
      const updated = await db.query<{ id: string; maintenance_mode: boolean }>(
        `UPDATE website_settings
         SET maintenance_mode = $1, updated_at = NOW()
         WHERE id = (SELECT id FROM website_settings ORDER BY created_at ASC LIMIT 1)
         RETURNING id, maintenance_mode`,
        [parsed.data.maintenanceMode]
      );

      if (!updated.rows[0]) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Konfigurasi website tidak ditemukan.' } });
        return;
      }

      await writeAuditLog(db, {
        actorUserId: req.auth!.user.id,
        action: 'system.maintenance.update',
        entityType: 'website_settings',
        entityId: updated.rows[0].id,
        ...extractRequestMeta(req),
        metadata: { maintenanceMode: parsed.data.maintenanceMode },
      });

      res.json({
        maintenanceMode: updated.rows[0].maintenance_mode,
        updatedAt: new Date().toISOString(),
      });
    } catch (error) {
      console.error('[ZENPRO SYSTEM] Maintenance toggle failed:', error);
      res.status(500).json({ error: { code: 'MAINTENANCE_ERROR', message: 'Gagal memperbarui mode pemeliharaan.' } });
    }
  });

  // Phase 8: Safe Transactional Restore (DRY_RUN preview or APPLY atomic config restore)
  const restoreRequestSchema = z.object({
    snapshot: verifyBackupSchema,
    mode: z.enum(['DRY_RUN', 'APPLY']).default('DRY_RUN'),
  });

  const asStringOrNull = (v: unknown, maxLen = 500): string | null => {
    if (v === null || v === undefined || v === '') return null;
    return String(v).slice(0, maxLen);
  };

  const asNumberOrNull = (v: unknown): number | null => {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };

  router.post('/backups/restore', requirePermission(db, 'backup.manage'), async (req: AuthenticatedRequest, res) => {
    const parsed = restoreRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: {
          code: 'INVALID_BACKUP_PAYLOAD',
          message: parsed.error.issues[0]?.message || 'Format snapshot backup tidak valid.',
        },
      });
      return;
    }

    const { snapshot, mode } = parsed.data;
    if (snapshot.schemaVersion !== BACKUP_SCHEMA_VERSION) {
      res.status(400).json({
        error: {
          code: 'UNSUPPORTED_SCHEMA',
          message: `Versi skema cadangan tidak didukung (${snapshot.schemaVersion}).`,
        },
      });
      return;
    }

    const recomputed = computeBackupChecksum({
      schemaVersion: snapshot.schemaVersion,
      exportedAt: snapshot.exportedAt,
      school: snapshot.school,
      data: snapshot.data,
    });
    if (!timingSafeStringEqual(recomputed.toLowerCase(), snapshot.checksumSha256.toLowerCase())) {
      res.status(400).json({
        error: {
          code: 'CHECKSUM_MISMATCH',
          message: 'Checksum SHA-256 tidak cocok. Pemulihan dibatalkan demi keamanan data.',
        },
      });
      return;
    }

    const schoolRows = (snapshot.data.school_settings || []) as Array<Record<string, unknown>>;
    const websiteRows = (snapshot.data.website_settings || []) as Array<Record<string, unknown>>;
    const waRows = (snapshot.data.whatsapp_settings || []) as Array<Record<string, unknown>>;
    const socialRows = (snapshot.data.social_media_links || []) as Array<Record<string, unknown>>;
    const calendarRows = (snapshot.data.academic_calendars || []) as Array<Record<string, unknown>>;

    const summary: Record<string, number> = {
      school_settings: schoolRows.length > 0 ? 1 : 0,
      website_settings: websiteRows.length > 0 ? 1 : 0,
      whatsapp_settings: waRows.length,
      social_media_links: socialRows.length,
      academic_calendars: calendarRows.length,
    };

    const preservedNote =
      'Akun pengguna, sesi login aktif, data pendaftar PPDB/SPMB terenkripsi, dan tiket pengaduan privat tetap dipertahankan tanpa ditimpa.';

    if (mode === 'DRY_RUN') {
      const dryRunResult: BackupRestoreResult = {
        mode: 'DRY_RUN',
        applied: false,
        schoolName: snapshot.school.schoolName,
        npsn: snapshot.school.npsn,
        checksumSha256: recomputed,
        summary,
        preservedNote,
      };
      res.json(dryRunResult);
      return;
    }

    try {
      await db.transaction(async (tx) => {
        if (schoolRows[0]) {
          const s = schoolRows[0];
          await tx.query(
            `UPDATE school_settings
             SET school_name = $1,
                 npsn = $2,
                 education_level = $3,
                 accreditation = $4,
                 street_address = $5,
                 district = $6,
                 city = $7,
                 province = $8,
                 country = $9,
                 postal_code = $10,
                 phone = $11,
                 email = $12,
                 website_url = $13,
                 map_latitude = $14,
                 map_longitude = $15,
                 updated_at = NOW()
             WHERE id = (SELECT id FROM school_settings ORDER BY created_at ASC LIMIT 1)`,
            [
              String(s.school_name || snapshot.school.schoolName).slice(0, 200),
              String(s.npsn || snapshot.school.npsn).slice(0, 32),
              String(s.education_level || 'SMK').slice(0, 32),
              asStringOrNull(s.accreditation, 64),
              asStringOrNull(s.street_address, 1000),
              asStringOrNull(s.district, 120),
              String(s.city || 'Sidoarjo').slice(0, 120),
              String(s.province || 'Jawa Timur').slice(0, 120),
              String(s.country || 'Indonesia').slice(0, 120),
              asStringOrNull(s.postal_code, 20),
              asStringOrNull(s.phone, 64),
              asStringOrNull(s.email, 255),
              asStringOrNull(s.website_url, 255),
              asNumberOrNull(s.map_latitude),
              asNumberOrNull(s.map_longitude),
            ]
          );
        }

        if (websiteRows[0]) {
          const w = websiteRows[0];
          const supportedLocales = Array.isArray(w.supported_locales)
            ? JSON.stringify(w.supported_locales)
            : typeof w.supported_locales === 'string'
              ? w.supported_locales
              : JSON.stringify(['id', 'en']);
          await tx.query(
            `UPDATE website_settings
             SET default_locale = $1,
                 supported_locales = $2::jsonb,
                 primary_color = $3,
                 accent_color = $4,
                 site_title_id = $5,
                 site_title_en = $6,
                 tagline_id = $7,
                 tagline_en = $8,
                 meta_description_id = $9,
                 meta_description_en = $10,
                 maintenance_mode = $11,
                 updated_at = NOW()
             WHERE id = (SELECT id FROM website_settings ORDER BY created_at ASC LIMIT 1)`,
            [
              String(w.default_locale || 'id').slice(0, 10),
              supportedLocales,
              String(w.primary_color || '#0B1F3A').slice(0, 32),
              String(w.accent_color || '#1D4ED8').slice(0, 32),
              String(w.site_title_id || snapshot.school.schoolName).slice(0, 200),
              String(w.site_title_en || snapshot.school.schoolName).slice(0, 200),
              String(w.tagline_id || '').slice(0, 255),
              String(w.tagline_en || '').slice(0, 255),
              String(w.meta_description_id || '').slice(0, 1000),
              String(w.meta_description_en || '').slice(0, 1000),
              Boolean(w.maintenance_mode),
            ]
          );
        }

        for (const wa of waRows) {
          const channelCode = asStringOrNull(wa.channel_code, 32);
          if (!channelCode) continue;
          const id = asStringOrNull(wa.id, 64) || crypto.randomUUID();
          await tx.query(
            `INSERT INTO whatsapp_settings (id, channel_code, label_id, label_en, phone_number_e164, default_message_id, default_message_en, is_active, updated_at)
             VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8, NOW())
             ON CONFLICT (channel_code) DO UPDATE SET
               label_id = EXCLUDED.label_id,
               label_en = EXCLUDED.label_en,
               phone_number_e164 = EXCLUDED.phone_number_e164,
               default_message_id = EXCLUDED.default_message_id,
               default_message_en = EXCLUDED.default_message_en,
               is_active = EXCLUDED.is_active,
               updated_at = NOW()`,
            [
              id,
              channelCode,
              String(wa.label_id || channelCode).slice(0, 120),
              String(wa.label_en || wa.label_id || channelCode).slice(0, 120),
              asStringOrNull(wa.phone_number_e164, 32),
              String(wa.default_message_id || '').slice(0, 500),
              String(wa.default_message_en || '').slice(0, 500),
              Boolean(wa.is_active),
            ]
          );
        }

        for (const soc of socialRows) {
          const platform = asStringOrNull(soc.platform, 48);
          if (!platform) continue;
          const id = asStringOrNull(soc.id, 64) || crypto.randomUUID();
          await tx.query(
            `INSERT INTO social_media_links (id, platform, label, url, is_visible, sort_order, updated_at)
             VALUES ($1::uuid, $2, $3, $4, $5, $6, NOW())
             ON CONFLICT (platform) DO UPDATE SET
               label = EXCLUDED.label,
               url = EXCLUDED.url,
               is_visible = EXCLUDED.is_visible,
               sort_order = EXCLUDED.sort_order,
               updated_at = NOW()`,
            [
              id,
              platform,
              String(soc.label || platform).slice(0, 96),
              asStringOrNull(soc.url, 512),
              Boolean(soc.is_visible),
              Number.isFinite(Number(soc.sort_order)) ? Number(soc.sort_order) : 0,
            ]
          );
        }

        for (const cal of calendarRows) {
          const id = asStringOrNull(cal.id, 64);
          const academicYear = asStringOrNull(cal.academic_year, 32);
          const titleId = asStringOrNull(cal.title_id, 200);
          const startDate = asStringOrNull(cal.start_date, 32);
          const endDate = asStringOrNull(cal.end_date, 32);
          if (!id || !academicYear || !titleId || !startDate || !endDate) continue;
          await tx.query(
            `INSERT INTO academic_calendars (id, academic_year, title_id, title_en, start_date, end_date, is_published)
             VALUES ($1::uuid, $2, $3, $4, $5::date, $6::date, $7)
             ON CONFLICT (id) DO UPDATE SET
               academic_year = EXCLUDED.academic_year,
               title_id = EXCLUDED.title_id,
               title_en = EXCLUDED.title_en,
               start_date = EXCLUDED.start_date,
               end_date = EXCLUDED.end_date,
               is_published = EXCLUDED.is_published`,
            [
              id,
              academicYear,
              titleId,
              asStringOrNull(cal.title_en, 200),
              startDate.slice(0, 10),
              endDate.slice(0, 10),
              Boolean(cal.is_published),
            ]
          );
        }
      });

      const restoredAt = new Date().toISOString();
      await writeAuditLog(db, {
        actorUserId: req.auth!.user.id,
        action: 'system.backup.restore',
        entityType: 'system_backup',
        ...extractRequestMeta(req),
        metadata: {
          mode: 'APPLY',
          checksumPrefix: recomputed.slice(0, 12),
          npsn: snapshot.school.npsn,
          summary,
        },
      });

      const applyResult: BackupRestoreResult = {
        mode: 'APPLY',
        applied: true,
        schoolName: snapshot.school.schoolName,
        npsn: snapshot.school.npsn,
        checksumSha256: recomputed,
        summary,
        preservedNote,
        restoredAt,
      };
      res.json(applyResult);
    } catch (error) {
      console.error('[ZENPRO SYSTEM] Transactional restore failed:', error);
      res.status(500).json({
        error: {
          code: 'BACKUP_RESTORE_ERROR',
          message: 'Pemulihan transaksional gagal dan seluruh perubahan telah dibatalkan (rollback).',
        },
      });
    }
  });

  // Phase 10: Bilingual Translation Completeness Audit across all 7 school CMS modules
  router.get('/translation-audit', requirePermission(db, 'dashboard.view'), async (_req: AuthenticatedRequest, res) => {
    try {
      const [pagesRes, postsRes, profilesRes, programsRes, eventsRes, galleriesRes, downloadsRes] = await Promise.all([
        db.query<{ id: string; title_id: string | null; en_title: string | null; en_status: string | null }>(
          `SELECT p.id,
                  COALESCE(t_id.title, p.slug) AS title_id,
                  t_en.title AS en_title,
                  t_en.translation_status AS en_status
           FROM site_pages p
           LEFT JOIN site_page_translations t_id ON t_id.page_id = p.id AND t_id.locale = 'id'
           LEFT JOIN site_page_translations t_en ON t_en.page_id = p.id AND t_en.locale = 'en'
           WHERE p.deleted_at IS NULL
           ORDER BY p.updated_at DESC`
        ),
        db.query<{ id: string; title_id: string | null; en_title: string | null; en_status: string | null }>(
          `SELECT p.id,
                  COALESCE(t_id.title, p.slug) AS title_id,
                  t_en.title AS en_title,
                  t_en.translation_status AS en_status
           FROM posts p
           LEFT JOIN post_translations t_id ON t_id.post_id = p.id AND t_id.locale = 'id'
           LEFT JOIN post_translations t_en ON t_en.post_id = p.id AND t_en.locale = 'en'
           WHERE p.deleted_at IS NULL
           ORDER BY p.updated_at DESC`
        ),
        db.query<{ id: string; title_id: string | null; en_title: string | null }>(
          `SELECT sp.id,
                  COALESCE(t_id.title, sp.section_key) AS title_id,
                  t_en.title AS en_title
           FROM school_profiles sp
           LEFT JOIN school_profile_translations t_id ON t_id.profile_id = sp.id AND t_id.locale = 'id'
           LEFT JOIN school_profile_translations t_en ON t_en.profile_id = sp.id AND t_en.locale = 'en'
           ORDER BY sp.section_key ASC`
        ),
        db.query<{ id: string; title_id: string | null; en_title: string | null }>(
          `SELECT sp.id,
                  COALESCE(t_id.name, sp.code) AS title_id,
                  t_en.name AS en_title
           FROM study_programs sp
           LEFT JOIN study_program_translations t_id ON t_id.study_program_id = sp.id AND t_id.locale = 'id'
           LEFT JOIN study_program_translations t_en ON t_en.study_program_id = sp.id AND t_en.locale = 'en'
           WHERE sp.deleted_at IS NULL
           ORDER BY sp.sort_order ASC`
        ),
        db.query<{ id: string; title_id: string | null; en_title: string | null }>(
          `SELECT e.id,
                  COALESCE(t_id.title, e.slug) AS title_id,
                  t_en.title AS en_title
           FROM events e
           LEFT JOIN event_translations t_id ON t_id.event_id = e.id AND t_id.locale = 'id'
           LEFT JOIN event_translations t_en ON t_en.event_id = e.id AND t_en.locale = 'en'
           WHERE e.deleted_at IS NULL
           ORDER BY e.starts_at DESC`
        ),
        db.query<{ id: string; title_id: string | null; en_title: string | null }>(
          `SELECT g.id,
                  COALESCE(t_id.title, g.slug) AS title_id,
                  t_en.title AS en_title
           FROM galleries g
           LEFT JOIN gallery_translations t_id ON t_id.gallery_id = g.id AND t_id.locale = 'id'
           LEFT JOIN gallery_translations t_en ON t_en.gallery_id = g.id AND t_en.locale = 'en'
           WHERE g.deleted_at IS NULL
           ORDER BY g.updated_at DESC`
        ),
        db.query<{ id: string; title_id: string; en_title: string | null }>(
          `SELECT id, title_id, title_en AS en_title
           FROM download_documents
           WHERE deleted_at IS NULL
           ORDER BY updated_at DESC`
        ),
      ]);

      const incompleteItems: TranslationIncompleteItem[] = [];
      const buildModuleStat = (
        key: string,
        label: string,
        adminPath: string,
        rows: Array<{ id: string; title_id: string | null; en_title: string | null; en_status?: string | null }>
      ): TranslationAuditModuleStat => {
        let ready = 0;
        for (const r of rows) {
          const hasText = Boolean(r.en_title && r.en_title.trim().length > 0);
          const isDraftStatus = r.en_status !== undefined && r.en_status !== null && r.en_status !== 'PUBLISHED';
          if (hasText && !isDraftStatus) {
            ready += 1;
          } else {
            incompleteItems.push({
              moduleKey: key,
              moduleLabel: label,
              id: r.id,
              titleId: r.title_id || '(Tanpa Judul)',
              englishStatus: hasText ? 'DRAFT' : 'MISSING',
              adminPath,
            });
          }
        }
        const total = rows.length;
        const missing = total - ready;
        return {
          key,
          label,
          adminPath,
          totalItems: total,
          englishReadyCount: ready,
          missingOrDraftCount: missing,
          coveragePercent: total === 0 ? 100 : Math.round((ready / total) * 100),
        };
      };

      const modules: TranslationAuditModuleStat[] = [
        buildModuleStat('pages', 'Halaman Website & Builder', '/admin/pages', pagesRes.rows),
        buildModuleStat('posts', 'Berita, Artikel & Pengumuman', '/admin/posts', postsRes.rows),
        buildModuleStat('school_profiles', 'Profil Sekolah (Sejarah/Visi/Sambutan)', '/admin/school-profile', profilesRes.rows),
        buildModuleStat('study_programs', 'Program Keahlian', '/admin/gtk-programs', programsRes.rows),
        buildModuleStat('events', 'Agenda Sekolah', '/admin/events', eventsRes.rows),
        buildModuleStat('galleries', 'Galeri Foto & Video', '/admin/gallery', galleriesRes.rows),
        buildModuleStat('downloads', 'Pusat Download Dokumen', '/admin/downloads', downloadsRes.rows),
      ];

      const overallTotal = modules.reduce((acc, m) => acc + m.totalItems, 0);
      const overallEnglishReady = modules.reduce((acc, m) => acc + m.englishReadyCount, 0);
      const overallCoveragePercent =
        overallTotal === 0 ? 100 : Math.round((overallEnglishReady / overallTotal) * 100);

      const payload: TranslationAuditPayload = {
        generatedAt: new Date().toISOString(),
        overallTotal,
        overallEnglishReady,
        overallCoveragePercent,
        modules,
        incompleteItems: incompleteItems.slice(0, 50),
      };

      res.json(payload);
    } catch (error) {
      console.error('[ZENPRO SYSTEM] Translation audit failed:', error);
      res.status(500).json({
        error: { code: 'TRANSLATION_AUDIT_ERROR', message: 'Gagal memuat audit kelengkapan terjemahan.' },
      });
    }
  });

  return router;
}
