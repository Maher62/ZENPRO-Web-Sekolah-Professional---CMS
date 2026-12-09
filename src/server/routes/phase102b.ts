import crypto from 'node:crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import sharp from 'sharp';
import { z } from 'zod';
import {
  ALUMNI_CATEGORIES,
  normalizeProfileFocalPoint,
  sanitizePlainText,
  validateAlumniSubmissionInput,
  type AlumniMemoryItem,
  type EditorialStatus,
  type GtkCategoryItem,
  type GtkChangeStatus,
  type GtkPendingChanges,
  type GtkProfileItem,
  type GtkStaffType,
  type PrincipalWelcomeDetail,
  type PublicAlumniMemory,
} from '../../shared/phase102bTypes';
import type { AppConfig } from '../config/env';
import type { DbClient } from '../db/client';
import {
  extractRequestMeta,
  requireAuth,
  requireCsrf,
  type AuthenticatedRequest,
} from '../middleware/auth';
import { createRateLimiter } from '../middleware/rateLimit';
import { hasAnyPermission } from '../security/rbac';
import { writeAuditLog } from '../services/auditService';
import { validateBrandImage } from '../services/brandingService';
import {
  buildStorageKey,
  getPublicMediaUrl,
  LocalStorageDriver,
  sanitizeOriginalFilename,
} from '../storage/storageDriver';

const uuidSchema = z.string().uuid('Format ID tidak valid.');
const focalPointSchema = z.enum(['center', 'left', 'right', 'top', 'bottom']);

function parseJsonNullable<T>(raw: unknown): T | null {
  if (!raw) return null;
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }
  if (typeof raw === 'object') return raw as T;
  return null;
}

// ============================================================================
// 1. PRINCIPAL WELCOME ADMIN ROUTER (/api/v1/admin/principal-welcome)
// ============================================================================

const principalWelcomeUpdateSchema = z.object({
  principalName: z.string().trim().min(2, 'Nama Kepala Sekolah minimal 2 karakter.').max(180),
  personTitle: z.string().trim().min(2, 'Jabatan wajib diisi.').max(160).default('Kepala Sekolah'),
  titleId: z.string().trim().min(3, 'Judul sambutan (ID) minimal 3 karakter.').max(200),
  contentId: z.string().trim().min(10, 'Isi sambutan (ID) minimal 10 karakter.').max(10000),
  titleEn: z.string().trim().max(200).optional().default(''),
  contentEn: z.string().trim().max(10000).optional().default(''),
  closingSignature: z.string().trim().max(200).nullable().optional(),
  mediaId: uuidSchema.nullable().optional(),
  photoFocalPoint: focalPointSchema.optional().default('top'),
  isActive: z.boolean().optional().default(true),
  displayOrder: z.number().int().min(0).max(999).optional().default(0),
  submitAction: z.enum(['DRAFT', 'PENDING_REVIEW', 'PUBLISHED', 'ARCHIVED']).optional().default('DRAFT'),
});

const principalReviewSchema = z.object({
  decision: z.enum(['APPROVE_PUBLISH', 'REJECT', 'ARCHIVE']),
  reason: z.string().trim().max(1000).optional(),
});

export function createAdminPrincipalWelcomeRouter(db: DbClient): Router {
  const router = Router();
  router.use(requireAuth(db));
  router.use(requireCsrf(db));

  const loadPrincipalWelcome = async (): Promise<PrincipalWelcomeDetail> => {
    const [schoolRes, profRes] = await Promise.all([
      db.query<{ principal_name: string | null }>(
        'SELECT principal_name FROM school_settings ORDER BY created_at ASC LIMIT 1'
      ),
      db.query<{
        id: string;
        section_key: string;
        status: string;
        media_id: string | null;
        media_vis: string | null;
        person_title: string | null;
        photo_focal_point: string | null;
        closing_signature: string | null;
        is_active: boolean | null;
        display_order: number | null;
        rejection_reason: string | null;
        published_at: Date | string | null;
        updated_at: Date | string;
        title_id: string | null;
        content_id: string | null;
        title_en: string | null;
        content_en: string | null;
      }>(
        `SELECT sp.id, sp.section_key, sp.status, sp.media_id, m.visibility AS media_vis,
                sp.person_title, sp.photo_focal_point, sp.closing_signature,
                sp.is_active, sp.display_order, sp.rejection_reason, sp.published_at, sp.updated_at,
                ti.title AS title_id, ti.content AS content_id,
                te.title AS title_en, te.content AS content_en
         FROM school_profiles sp
         LEFT JOIN media_assets m ON m.id = sp.media_id AND m.deleted_at IS NULL
         LEFT JOIN school_profile_translations ti ON ti.profile_id = sp.id AND ti.locale = 'id'
         LEFT JOIN school_profile_translations te ON te.profile_id = sp.id AND te.locale = 'en'
         WHERE sp.section_key = 'PRINCIPAL_MESSAGE'
         LIMIT 1`
      ),
    ]);

    const principalName = schoolRes.rows[0]?.principal_name || '';
    const r = profRes.rows[0];

    if (!r) {
      return {
        id: '',
        sectionKey: 'PRINCIPAL_MESSAGE',
        principalName,
        personTitle: 'Kepala Sekolah',
        titleId: 'Sambutan Kepala Sekolah',
        contentId: '',
        titleEn: 'Principal Welcome Message',
        contentEn: '',
        closingSignature: null,
        mediaId: null,
        photoUrl: null,
        photoFocalPoint: 'top',
        status: 'DRAFT',
        isActive: true,
        displayOrder: 0,
        rejectionReason: null,
        publishedAt: null,
        updatedAt: new Date().toISOString(),
      };
    }

    return {
      id: r.id,
      sectionKey: 'PRINCIPAL_MESSAGE',
      principalName,
      personTitle: r.person_title || 'Kepala Sekolah',
      titleId: r.title_id || 'Sambutan Kepala Sekolah',
      contentId: r.content_id || '',
      titleEn: r.title_en || '',
      contentEn: r.content_en || '',
      closingSignature: r.closing_signature,
      mediaId: r.media_id,
      photoUrl: r.media_id && r.media_vis === 'PUBLIC' ? getPublicMediaUrl(r.media_id, 'PUBLIC') : null,
      photoFocalPoint: normalizeProfileFocalPoint(r.photo_focal_point),
      status: (r.status as EditorialStatus) || 'DRAFT',
      isActive: r.is_active ?? true,
      displayOrder: r.display_order ?? 0,
      rejectionReason: r.rejection_reason,
      publishedAt: r.published_at ? new Date(r.published_at).toISOString() : null,
      updatedAt: new Date(r.updated_at).toISOString(),
    };
  };

  router.get('/', async (req: AuthenticatedRequest, res) => {
    const perms = req.auth!.user.permissions;
    if (
      !hasAnyPermission(perms, [
        'principal_welcome.view',
        'principal_welcome.edit',
        'principal_welcome.publish',
        'school_profile.manage',
      ])
    ) {
      res.status(403).json({
        error: { code: 'FORBIDDEN', message: 'Anda tidak memiliki izin melihat Sambutan Kepala Sekolah.' },
      });
      return;
    }

    try {
      const item = await loadPrincipalWelcome();
      res.json({ item });
    } catch (error) {
      console.error('[ZENPRO 10.2B] Load principal welcome error:', error);
      res.status(500).json({
        error: { code: 'PRINCIPAL_LOAD_ERROR', message: 'Gagal memuat data Sambutan Kepala Sekolah.' },
      });
    }
  });

  router.put('/', async (req: AuthenticatedRequest, res) => {
    const perms = req.auth!.user.permissions;
    const canEdit = hasAnyPermission(perms, [
      'principal_welcome.edit',
      'principal_welcome.publish',
      'school_profile.manage',
    ]);
    const canPublish = hasAnyPermission(perms, ['principal_welcome.publish', 'school_profile.manage']);

    if (!canEdit) {
      res.status(403).json({
        error: { code: 'FORBIDDEN', message: 'Anda tidak memiliki izin mengubah Sambutan Kepala Sekolah.' },
      });
      return;
    }

    const parsed = principalWelcomeUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: parsed.error.issues[0]?.message || 'Data Sambutan Kepala Sekolah tidak valid.',
        },
      });
      return;
    }

    if (parsed.data.submitAction === 'PUBLISHED' && !canPublish) {
      await writeAuditLog(db, {
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        action: 'principal_welcome.publish',
        entityType: 'school_profile',
        entityId: 'PRINCIPAL_MESSAGE',
        status: 'DENIED',
        ...extractRequestMeta(req),
      });
      res.status(403).json({
        error: {
          code: 'PUBLISH_FORBIDDEN',
          message: 'Anda tidak memiliki izin menerbitkan Sambutan Kepala Sekolah. Simpan sebagai Draf atau Ajukan Peninjauan.',
        },
      });
      return;
    }

    try {
      if (parsed.data.mediaId) {
        const mediaCheck = await db.query<{ id: string }>(
          `SELECT id FROM media_assets WHERE id = $1 AND deleted_at IS NULL`,
          [parsed.data.mediaId]
        );
        if (mediaCheck.rows.length === 0) {
          res.status(400).json({
            error: { code: 'INVALID_MEDIA', message: 'Foto Kepala Sekolah tidak ditemukan di Media Library.' },
          });
          return;
        }
      }

      const d = parsed.data;
      const actor = req.auth!.user;

      await db.transaction(async (tx) => {
        // Keep principal_name synchronized with school_settings (single source of truth)
        await tx.query(
          `UPDATE school_settings
           SET principal_name = $1, updated_at = NOW()
           WHERE id = (SELECT id FROM school_settings ORDER BY created_at ASC LIMIT 1)`,
          [d.principalName]
        );

        const existing = await tx.query<{ id: string }>(
          `SELECT id FROM school_profiles WHERE section_key = 'PRINCIPAL_MESSAGE' LIMIT 1`
        );
        const profileId = existing.rows[0]?.id || crypto.randomUUID();
        const isPublishing = d.submitAction === 'PUBLISHED';

        if (existing.rows.length === 0) {
          await tx.query(
            `INSERT INTO school_profiles (
              id, section_key, status, media_id, person_title, photo_focal_point,
              closing_signature, is_active, display_order, author_id, reviewer_id,
              rejection_reason, published_at, updated_at
            ) VALUES (
              $1, 'PRINCIPAL_MESSAGE', $2, $3, $4, $5, $6, $7, $8, $9, $10, NULL,
              CASE WHEN $11::boolean THEN NOW() ELSE NULL END, NOW()
            )`,
            [
              profileId,
              d.submitAction,
              d.mediaId ?? null,
              d.personTitle,
              d.photoFocalPoint,
              d.closingSignature || null,
              d.isActive,
              d.displayOrder,
              actor.id,
              isPublishing ? actor.id : null,
              isPublishing,
            ]
          );
        } else {
          await tx.query(
            `UPDATE school_profiles
             SET status = $1::text,
                 media_id = $2,
                 person_title = $3,
                 photo_focal_point = $4,
                 closing_signature = $5,
                 is_active = $6,
                 display_order = $7,
                 author_id = COALESCE(author_id, $8),
                 reviewer_id = CASE WHEN $9::boolean THEN $8 ELSE reviewer_id END,
                 rejection_reason = CASE WHEN $1::text IN ('DRAFT', 'PENDING_REVIEW', 'PUBLISHED') THEN NULL ELSE rejection_reason END,
                 published_at = CASE WHEN $9::boolean THEN COALESCE(published_at, NOW()) ELSE published_at END,
                 updated_at = NOW()
             WHERE id = $10`,
            [
              d.submitAction,
              d.mediaId ?? null,
              d.personTitle,
              d.photoFocalPoint,
              d.closingSignature || null,
              d.isActive,
              d.displayOrder,
              actor.id,
              isPublishing,
              profileId,
            ]
          );
        }

        await tx.query(
          `INSERT INTO school_profile_translations (id, profile_id, locale, title, content)
           VALUES ($1, $2, 'id', $3, $4)
           ON CONFLICT (profile_id, locale) DO UPDATE SET title = EXCLUDED.title, content = EXCLUDED.content`,
          [crypto.randomUUID(), profileId, d.titleId, d.contentId]
        );
        await tx.query(
          `INSERT INTO school_profile_translations (id, profile_id, locale, title, content)
           VALUES ($1, $2, 'en', $3, $4)
           ON CONFLICT (profile_id, locale) DO UPDATE SET title = EXCLUDED.title, content = EXCLUDED.content`,
          [crypto.randomUUID(), profileId, d.titleEn || '', d.contentEn || '']
        );

        await writeAuditLog(tx, {
          actorUserId: actor.id,
          actorEmail: actor.email,
          action: 'principal_welcome.update',
          entityType: 'school_profile',
          entityId: profileId,
          status: 'SUCCESS',
          ...extractRequestMeta(req),
          metadata: {
            principalName: d.principalName,
            status: d.submitAction,
            isActive: d.isActive,
            photoFocalPoint: d.photoFocalPoint,
          },
        });
      });

      const item = await loadPrincipalWelcome();
      res.json({ item });
    } catch (error) {
      console.error('[ZENPRO 10.2B] Update principal welcome error:', error);
      res.status(500).json({
        error: { code: 'PRINCIPAL_UPDATE_ERROR', message: 'Gagal menyimpan Sambutan Kepala Sekolah.' },
      });
    }
  });

  router.post('/review', async (req: AuthenticatedRequest, res) => {
    const perms = req.auth!.user.permissions;
    if (!hasAnyPermission(perms, ['principal_welcome.publish', 'school_profile.manage'])) {
      res.status(403).json({
        error: { code: 'FORBIDDEN', message: 'Anda tidak memiliki izin meninjau atau menerbitkan Sambutan Kepala Sekolah.' },
      });
      return;
    }

    const parsed = principalReviewSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: 'Keputusan peninjauan tidak valid.' },
      });
      return;
    }

    if (parsed.data.decision === 'REJECT' && (!parsed.data.reason || parsed.data.reason.length < 3)) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: 'Alasan penolakan minimal 3 karakter.' },
      });
      return;
    }

    try {
      const nextStatus: EditorialStatus =
        parsed.data.decision === 'APPROVE_PUBLISH'
          ? 'PUBLISHED'
          : parsed.data.decision === 'REJECT'
            ? 'REJECTED'
            : 'ARCHIVED';

      await db.transaction(async (tx) => {
        const resUpd = await tx.query<{ id: string }>(
          `UPDATE school_profiles
           SET status = $1::text,
               reviewer_id = $2,
               rejection_reason = $3,
               is_active = CASE WHEN $1::text = 'ARCHIVED' THEN FALSE ELSE is_active END,
               published_at = CASE WHEN $1::text = 'PUBLISHED' THEN COALESCE(published_at, NOW()) ELSE published_at END,
               updated_at = NOW()
           WHERE section_key = 'PRINCIPAL_MESSAGE'
           RETURNING id`,
          [nextStatus, req.auth!.user.id, parsed.data.decision === 'REJECT' ? parsed.data.reason! : null]
        );
        await writeAuditLog(tx, {
          actorUserId: req.auth!.user.id,
          actorEmail: req.auth!.user.email,
          action: `principal_welcome.${parsed.data.decision.toLowerCase()}`,
          entityType: 'school_profile',
          entityId: resUpd.rows[0]?.id || 'PRINCIPAL_MESSAGE',
          status: 'SUCCESS',
          ...extractRequestMeta(req),
          metadata: { nextStatus, reason: parsed.data.reason || null },
        });
      });

      const item = await loadPrincipalWelcome();
      res.json({ item });
    } catch (error) {
      console.error('[ZENPRO 10.2B] Review principal welcome error:', error);
      res.status(500).json({
        error: { code: 'PRINCIPAL_REVIEW_ERROR', message: 'Gagal memproses peninjauan Sambutan Kepala Sekolah.' },
      });
    }
  });

  return router;
}

// ============================================================================
// 2. GTK COLLABORATIVE MANAGEMENT ROUTER (/api/v1/admin/gtk)
// ============================================================================

const gtkCategoryCreateSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2)
    .max(64)
    .regex(/^[A-Za-z0-9_]+$/, 'Kode kategori hanya boleh huruf, angka, dan underscore.'),
  nameId: z.string().trim().min(2, 'Nama kategori (ID) minimal 2 karakter.').max(120),
  nameEn: z.string().trim().min(2, 'Nama kategori (EN) minimal 2 karakter.').max(120),
  staffType: z.enum(['TEACHER', 'STAFF']).default('TEACHER'),
  isActive: z.boolean().optional().default(true),
  sortOrder: z.number().int().min(0).max(999).optional().default(0),
});

const gtkCategoryPatchSchema = gtkCategoryCreateSchema.partial();

const gtkProfileCreateSchema = z.object({
  staffType: z.enum(['TEACHER', 'STAFF']),
  fullName: z.string().trim().min(2, 'Nama lengkap minimal 2 karakter.').max(180),
  positionId: uuidSchema.nullable().optional(),
  userId: uuidSchema.nullable().optional(),
  department: z.string().trim().max(120).nullable().optional(),
  subjectArea: z.string().trim().max(160).nullable().optional(),
  nip: z.string().trim().max(64).nullable().optional(),
  nuptk: z.string().trim().max(64).nullable().optional(),
  photoMediaId: uuidSchema.nullable().optional(),
  photoFocalPoint: focalPointSchema.optional().default('top'),
  bioId: z.string().trim().max(2000).nullable().optional(),
  bioEn: z.string().trim().max(2000).nullable().optional(),
  messageId: z.string().trim().max(1500).nullable().optional(),
  messageEn: z.string().trim().max(1500).nullable().optional(),
  isActive: z.boolean().optional().default(true),
  isVisible: z.boolean().optional().default(true),
  sortOrder: z.number().int().min(0).max(9999).optional().default(0),
  submitAction: z.enum(['DRAFT', 'PENDING_REVIEW', 'PUBLISHED']).optional().default('DRAFT'),
});

const gtkProfilePatchSchema = gtkProfileCreateSchema.partial();

const gtkReviewSchema = z.object({
  decision: z.enum(['APPROVE_PUBLISH', 'REJECT', 'ARCHIVE']),
  reason: z.string().trim().max(1000).optional(),
});

export function createAdminGtkRouter(db: DbClient): Router {
  const router = Router();
  router.use(requireAuth(db));
  router.use(requireCsrf(db));

  const hasGtkViewAccess = (perms: readonly string[]) =>
    hasAnyPermission(perms, [
      'gtk.view',
      'gtk.create',
      'gtk.edit_own',
      'gtk.edit_all',
      'gtk.review',
      'gtk.publish',
      'gtk.manage_categories',
      'school_profile.manage',
    ]);

  router.get('/summary', async (req: AuthenticatedRequest, res) => {
    if (!hasGtkViewAccess(req.auth!.user.permissions)) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Akses GTK ditolak.' } });
      return;
    }
    try {
      const [countsRes, catRes] = await Promise.all([
        db.query<{
          total_count: string;
          published_count: string;
          draft_count: string;
          pending_profiles_count: string;
          pending_changes_count: string;
        }>(
          `SELECT
             COUNT(*)::text AS total_count,
             COUNT(*) FILTER (WHERE status = 'PUBLISHED' AND is_active = TRUE)::text AS published_count,
             COUNT(*) FILTER (WHERE status = 'DRAFT')::text AS draft_count,
             COUNT(*) FILTER (WHERE status = 'PENDING_REVIEW')::text AS pending_profiles_count,
             COUNT(*) FILTER (WHERE change_status = 'PENDING_REVIEW')::text AS pending_changes_count
           FROM staff_profiles
           WHERE deleted_at IS NULL`
        ),
        db.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM staff_positions'),
      ]);
      const c = countsRes.rows[0];
      res.json({
        totalCount: Number.parseInt(c?.total_count || '0', 10),
        publishedCount: Number.parseInt(c?.published_count || '0', 10),
        draftCount: Number.parseInt(c?.draft_count || '0', 10),
        pendingProfilesCount: Number.parseInt(c?.pending_profiles_count || '0', 10),
        pendingChangesCount: Number.parseInt(c?.pending_changes_count || '0', 10),
        categoriesCount: Number.parseInt(catRes.rows[0]?.count || '0', 10),
      });
    } catch (error) {
      console.error('[ZENPRO 10.2B] GTK summary error:', error);
      res.status(500).json({ error: { code: 'GTK_SUMMARY_ERROR', message: 'Gagal memuat ringkasan GTK.' } });
    }
  });

  router.get('/users-lookup', async (req: AuthenticatedRequest, res) => {
    const perms = req.auth!.user.permissions;
    if (!hasAnyPermission(perms, ['gtk.create', 'gtk.edit_all', 'school_profile.manage'])) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Tidak memiliki izin menautkan akun pengguna.' } });
      return;
    }
    try {
      const rows = await db.query<{ id: string; email: string; full_name: string }>(
        `SELECT id, email, full_name FROM users WHERE is_active = TRUE AND deleted_at IS NULL ORDER BY full_name ASC LIMIT 200`
      );
      res.json({
        items: rows.rows.map((r) => ({ id: r.id, email: r.email, fullName: r.full_name })),
      });
    } catch (error) {
      console.error('[ZENPRO 10.2B] GTK users lookup error:', error);
      res.status(500).json({ error: { code: 'USERS_LOOKUP_ERROR', message: 'Gagal memuat daftar akun.' } });
    }
  });

  // ---------- GTK CATEGORIES ----------
  router.get('/categories', async (req: AuthenticatedRequest, res) => {
    if (!hasGtkViewAccess(req.auth!.user.permissions)) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Akses kategori GTK ditolak.' } });
      return;
    }
    try {
      const rows = await db.query<{
        id: string;
        code: string;
        name_id: string;
        name_en: string;
        staff_type: string | null;
        is_active: boolean | null;
        sort_order: number;
        profiles_count: string;
      }>(
        `SELECT p.id, p.code, p.name_id, p.name_en, p.staff_type, p.is_active, p.sort_order,
                COUNT(s.id) FILTER (WHERE s.deleted_at IS NULL)::text AS profiles_count
         FROM staff_positions p
         LEFT JOIN staff_profiles s ON s.position_id = p.id
         GROUP BY p.id
         ORDER BY p.sort_order ASC, p.name_id ASC`
      );
      const items: GtkCategoryItem[] = rows.rows.map((r) => ({
        id: r.id,
        code: r.code,
        nameId: r.name_id,
        nameEn: r.name_en,
        staffType: r.staff_type === 'STAFF' ? 'STAFF' : 'TEACHER',
        isActive: r.is_active ?? true,
        sortOrder: r.sort_order,
        profilesCount: Number.parseInt(r.profiles_count || '0', 10),
      }));
      res.json({ items });
    } catch (error) {
      console.error('[ZENPRO 10.2B] GTK categories list error:', error);
      res.status(500).json({ error: { code: 'GTK_CATEGORIES_ERROR', message: 'Gagal memuat kategori GTK.' } });
    }
  });

  router.post('/categories', async (req: AuthenticatedRequest, res) => {
    if (!hasAnyPermission(req.auth!.user.permissions, ['gtk.manage_categories', 'school_profile.manage'])) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Anda tidak memiliki izin menambah kategori GTK.' } });
      return;
    }
    const parsed = gtkCategoryCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Data kategori GTK tidak valid.' },
      });
      return;
    }

    try {
      const id = crypto.randomUUID();
      const code = parsed.data.code.toUpperCase();
      await db.transaction(async (tx) => {
        await tx.query(
          `INSERT INTO staff_positions (id, code, name_id, name_en, staff_type, is_active, sort_order)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [id, code, parsed.data.nameId, parsed.data.nameEn, parsed.data.staffType, parsed.data.isActive, parsed.data.sortOrder]
        );
        await writeAuditLog(tx, {
          actorUserId: req.auth!.user.id,
          actorEmail: req.auth!.user.email,
          action: 'gtk.category.create',
          entityType: 'staff_position',
          entityId: id,
          status: 'SUCCESS',
          ...extractRequestMeta(req),
          metadata: { code, nameId: parsed.data.nameId, staffType: parsed.data.staffType },
        });
      });
      res.status(201).json({ id, code });
    } catch (error: unknown) {
      if ((error as { code?: string })?.code === '23505') {
        res.status(409).json({ error: { code: 'DUPLICATE_CODE', message: 'Kode kategori GTK sudah digunakan.' } });
        return;
      }
      console.error('[ZENPRO 10.2B] Create GTK category error:', error);
      res.status(500).json({ error: { code: 'GTK_CATEGORY_CREATE_ERROR', message: 'Gagal membuat kategori GTK.' } });
    }
  });

  router.patch('/categories/:id', async (req: AuthenticatedRequest, res) => {
    if (!hasAnyPermission(req.auth!.user.permissions, ['gtk.manage_categories', 'school_profile.manage'])) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Anda tidak memiliki izin mengubah kategori GTK.' } });
      return;
    }
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: { code: 'INVALID_ID', message: 'ID kategori tidak valid.' } });
      return;
    }
    const parsed = gtkCategoryPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Pembaruan kategori tidak valid.' },
      });
      return;
    }

    try {
      const existing = await db.query<{
        code: string;
        name_id: string;
        name_en: string;
        staff_type: string;
        is_active: boolean;
        sort_order: number;
      }>('SELECT code, name_id, name_en, staff_type, is_active, sort_order FROM staff_positions WHERE id = $1', [
        idCheck.data,
      ]);
      if (existing.rows.length === 0) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Kategori GTK tidak ditemukan.' } });
        return;
      }
      const cur = existing.rows[0];
      await db.transaction(async (tx) => {
        await tx.query(
          `UPDATE staff_positions
           SET code = $1, name_id = $2, name_en = $3, staff_type = $4, is_active = $5, sort_order = $6
           WHERE id = $7`,
          [
            parsed.data.code ? parsed.data.code.toUpperCase() : cur.code,
            parsed.data.nameId ?? cur.name_id,
            parsed.data.nameEn ?? cur.name_en,
            parsed.data.staffType ?? cur.staff_type,
            parsed.data.isActive ?? cur.is_active,
            parsed.data.sortOrder ?? cur.sort_order,
            idCheck.data,
          ]
        );
        await writeAuditLog(tx, {
          actorUserId: req.auth!.user.id,
          actorEmail: req.auth!.user.email,
          action: 'gtk.category.update',
          entityType: 'staff_position',
          entityId: idCheck.data,
          status: 'SUCCESS',
          ...extractRequestMeta(req),
        });
      });
      res.json({ ok: true });
    } catch (error) {
      console.error('[ZENPRO 10.2B] Patch GTK category error:', error);
      res.status(500).json({ error: { code: 'GTK_CATEGORY_UPDATE_ERROR', message: 'Gagal memperbarui kategori GTK.' } });
    }
  });

  router.delete('/categories/:id', async (req: AuthenticatedRequest, res) => {
    if (!hasAnyPermission(req.auth!.user.permissions, ['gtk.manage_categories', 'school_profile.manage'])) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Anda tidak memiliki izin menghapus kategori GTK.' } });
      return;
    }
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: { code: 'INVALID_ID', message: 'ID kategori tidak valid.' } });
      return;
    }

    try {
      const inUse = await db.query<{ count: string }>(
        'SELECT COUNT(*)::text AS count FROM staff_profiles WHERE position_id = $1 AND deleted_at IS NULL',
        [idCheck.data]
      );
      if (Number.parseInt(inUse.rows[0]?.count || '0', 10) > 0) {
        res.status(409).json({
          error: {
            code: 'CATEGORY_IN_USE',
            message: 'Kategori masih digunakan oleh profil GTK aktif. Pindahkan profil terlebih dahulu atau nonaktifkan kategori ini.',
          },
        });
        return;
      }

      const del = await db.query('DELETE FROM staff_positions WHERE id = $1', [idCheck.data]);
      if (del.rowCount === 0) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Kategori GTK tidak ditemukan.' } });
        return;
      }
      await writeAuditLog(db, {
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        action: 'gtk.category.delete',
        entityType: 'staff_position',
        entityId: idCheck.data,
        status: 'SUCCESS',
        ...extractRequestMeta(req),
      });
      res.json({ ok: true });
    } catch (error) {
      console.error('[ZENPRO 10.2B] Delete GTK category error:', error);
      res.status(500).json({ error: { code: 'GTK_CATEGORY_DELETE_ERROR', message: 'Gagal menghapus kategori GTK.' } });
    }
  });

  // ---------- GTK PROFILES ----------
  const mapGtkRow = async (
    r: {
      id: string;
      staff_type: string;
      full_name: string;
      position_id: string | null;
      pos_name_id: string | null;
      pos_name_en: string | null;
      user_id: string | null;
      linked_email: string | null;
      department: string | null;
      subject_area: string | null;
      nip: string | null;
      nuptk: string | null;
      photo_media_id: string | null;
      media_vis: string | null;
      photo_focal_point: string | null;
      bio_id: string | null;
      bio_en: string | null;
      message_id: string | null;
      message_en: string | null;
      status: string | null;
      is_active: boolean | null;
      is_visible: boolean;
      sort_order: number;
      change_status: string | null;
      pending_changes_json: unknown;
      rejection_reason: string | null;
      published_at: Date | string | null;
      updated_at: Date | string;
    },
    canSeeInternalIds: boolean,
    actorUserId: string
  ): Promise<GtkProfileItem> => {
    const pendingChanges = parseJsonNullable<GtkPendingChanges>(r.pending_changes_json);
    let pendingPhotoUrl: string | null = null;
    if (pendingChanges?.photoMediaId) {
      pendingPhotoUrl = getPublicMediaUrl(pendingChanges.photoMediaId, 'PUBLIC');
    }
    const allowIds = canSeeInternalIds || r.user_id === actorUserId;
    return {
      id: r.id,
      staffType: (r.staff_type === 'STAFF' ? 'STAFF' : 'TEACHER') as GtkStaffType,
      fullName: r.full_name,
      positionId: r.position_id,
      positionNameId: r.pos_name_id,
      positionNameEn: r.pos_name_en,
      userId: r.user_id,
      linkedUserEmail: canSeeInternalIds ? r.linked_email : r.user_id === actorUserId ? r.linked_email : null,
      department: r.department,
      subjectArea: r.subject_area,
      nip: allowIds ? r.nip : null,
      nuptk: allowIds ? r.nuptk : null,
      photoMediaId: r.photo_media_id,
      photoUrl: r.photo_media_id && r.media_vis === 'PUBLIC' ? getPublicMediaUrl(r.photo_media_id, 'PUBLIC') : null,
      photoFocalPoint: normalizeProfileFocalPoint(r.photo_focal_point),
      bioId: r.bio_id,
      bioEn: r.bio_en,
      messageId: r.message_id,
      messageEn: r.message_en,
      status: (r.status as EditorialStatus) || 'PUBLISHED',
      isActive: r.is_active ?? true,
      isVisible: r.is_visible,
      sortOrder: r.sort_order,
      changeStatus: (r.change_status as GtkChangeStatus) || 'NONE',
      pendingChanges,
      pendingPhotoUrl,
      rejectionReason: r.rejection_reason,
      publishedAt: r.published_at ? new Date(r.published_at).toISOString() : null,
      updatedAt: new Date(r.updated_at).toISOString(),
    };
  };

  router.get('/my-profile', async (req: AuthenticatedRequest, res) => {
    if (!hasGtkViewAccess(req.auth!.user.permissions)) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Akses profil GTK ditolak.' } });
      return;
    }
    try {
      const rows = await db.query<{
        id: string;
        staff_type: string;
        full_name: string;
        position_id: string | null;
        pos_name_id: string | null;
        pos_name_en: string | null;
        user_id: string | null;
        linked_email: string | null;
        department: string | null;
        subject_area: string | null;
        nip: string | null;
        nuptk: string | null;
        photo_media_id: string | null;
        media_vis: string | null;
        photo_focal_point: string | null;
        bio_id: string | null;
        bio_en: string | null;
        message_id: string | null;
        message_en: string | null;
        status: string | null;
        is_active: boolean | null;
        is_visible: boolean;
        sort_order: number;
        change_status: string | null;
        pending_changes_json: unknown;
        rejection_reason: string | null;
        published_at: Date | string | null;
        updated_at: Date | string;
      }>(
        `SELECT s.id, s.staff_type, s.full_name, s.position_id,
                p.name_id AS pos_name_id, p.name_en AS pos_name_en,
                s.user_id, u.email AS linked_email, s.department, s.subject_area,
                s.nip, s.nuptk, s.photo_media_id, m.visibility AS media_vis, s.photo_focal_point,
                s.bio_id, s.bio_en, s.message_id, s.message_en,
                s.status, s.is_active, s.is_visible, s.sort_order,
                s.change_status, s.pending_changes_json, s.rejection_reason,
                s.published_at, s.updated_at
         FROM staff_profiles s
         LEFT JOIN staff_positions p ON p.id = s.position_id
         LEFT JOIN users u ON u.id = s.user_id
         LEFT JOIN media_assets m ON m.id = s.photo_media_id AND m.deleted_at IS NULL
         WHERE s.user_id = $1 AND s.deleted_at IS NULL
         LIMIT 1`,
        [req.auth!.user.id]
      );
      if (rows.rows.length === 0) {
        res.json({ item: null });
        return;
      }
      const item = await mapGtkRow(rows.rows[0], true, req.auth!.user.id);
      res.json({ item });
    } catch (error) {
      console.error('[ZENPRO 10.2B] Load own GTK profile error:', error);
      res.status(500).json({ error: { code: 'GTK_MY_PROFILE_ERROR', message: 'Gagal memuat profil GTK Anda.' } });
    }
  });

  router.get('/profiles', async (req: AuthenticatedRequest, res) => {
    const perms = req.auth!.user.permissions;
    if (!hasGtkViewAccess(perms)) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Anda tidak memiliki izin melihat daftar GTK.' } });
      return;
    }

    try {
      const staffType = String(req.query.staffType || '').toUpperCase();
      const status = String(req.query.status || '').toUpperCase();
      const pendingOnly = String(req.query.pending || '') === 'true';
      const mineOnly = String(req.query.mine || '') === 'true';
      const search = String(req.query.search || '').trim();

      const conditions = ['s.deleted_at IS NULL'];
      const params: unknown[] = [];

      if (staffType === 'TEACHER' || staffType === 'STAFF') {
        params.push(staffType);
        conditions.push(`s.staff_type = $${params.length}`);
      }
      if (['DRAFT', 'PENDING_REVIEW', 'PUBLISHED', 'REJECTED', 'ARCHIVED'].includes(status)) {
        params.push(status);
        conditions.push(`s.status = $${params.length}`);
      }
      if (pendingOnly) {
        conditions.push(`(s.status = 'PENDING_REVIEW' OR s.change_status = 'PENDING_REVIEW')`);
      }
      if (mineOnly) {
        params.push(req.auth!.user.id);
        conditions.push(`(s.user_id = $${params.length} OR s.created_by_id = $${params.length})`);
      }
      if (search.length > 0) {
        params.push(`%${search}%`);
        conditions.push(
          `(s.full_name ILIKE $${params.length} OR s.department ILIKE $${params.length} OR s.subject_area ILIKE $${params.length} OR p.name_id ILIKE $${params.length})`
        );
      }

      const rows = await db.query<{
        id: string;
        staff_type: string;
        full_name: string;
        position_id: string | null;
        pos_name_id: string | null;
        pos_name_en: string | null;
        user_id: string | null;
        linked_email: string | null;
        department: string | null;
        subject_area: string | null;
        nip: string | null;
        nuptk: string | null;
        photo_media_id: string | null;
        media_vis: string | null;
        photo_focal_point: string | null;
        bio_id: string | null;
        bio_en: string | null;
        message_id: string | null;
        message_en: string | null;
        status: string | null;
        is_active: boolean | null;
        is_visible: boolean;
        sort_order: number;
        change_status: string | null;
        pending_changes_json: unknown;
        rejection_reason: string | null;
        published_at: Date | string | null;
        updated_at: Date | string;
      }>(
        `SELECT s.id, s.staff_type, s.full_name, s.position_id,
                p.name_id AS pos_name_id, p.name_en AS pos_name_en,
                s.user_id, u.email AS linked_email, s.department, s.subject_area,
                s.nip, s.nuptk, s.photo_media_id, m.visibility AS media_vis, s.photo_focal_point,
                s.bio_id, s.bio_en, s.message_id, s.message_en,
                s.status, s.is_active, s.is_visible, s.sort_order,
                s.change_status, s.pending_changes_json, s.rejection_reason,
                s.published_at, s.updated_at
         FROM staff_profiles s
         LEFT JOIN staff_positions p ON p.id = s.position_id
         LEFT JOIN users u ON u.id = s.user_id
         LEFT JOIN media_assets m ON m.id = s.photo_media_id AND m.deleted_at IS NULL
         WHERE ${conditions.join(' AND ')}
         ORDER BY s.sort_order ASC, s.full_name ASC
         LIMIT 200`,
        params
      );

      const canSeeInternalIds = hasAnyPermission(perms, [
        'gtk.edit_all',
        'gtk.review',
        'gtk.publish',
        'school_profile.manage',
      ]);
      const items = await Promise.all(rows.rows.map((r) => mapGtkRow(r, canSeeInternalIds, req.auth!.user.id)));
      res.json({ items });
    } catch (error) {
      console.error('[ZENPRO 10.2B] GTK profiles list error:', error);
      res.status(500).json({ error: { code: 'GTK_LIST_ERROR', message: 'Gagal memuat daftar GTK.' } });
    }
  });

  router.post('/profiles', async (req: AuthenticatedRequest, res) => {
    const perms = req.auth!.user.permissions;
    const canCreate = hasAnyPermission(perms, ['gtk.create', 'school_profile.manage']);
    const canPublish = hasAnyPermission(perms, ['gtk.publish', 'school_profile.manage']);
    if (!canCreate) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Anda tidak memiliki izin menambahkan data GTK.' } });
      return;
    }

    const parsed = gtkProfileCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Data profil GTK tidak valid.' },
      });
      return;
    }

    if (parsed.data.submitAction === 'PUBLISHED' && !canPublish) {
      res.status(403).json({
        error: {
          code: 'PUBLISH_FORBIDDEN',
          message: 'Anda tidak memiliki izin menerbitkan profil GTK secara langsung. Simpan sebagai Draf atau Ajukan Peninjauan.',
        },
      });
      return;
    }

    try {
      const id = crypto.randomUUID();
      const d = parsed.data;
      const actor = req.auth!.user;
      const status: EditorialStatus = d.submitAction;
      const isPublishing = status === 'PUBLISHED';

      await db.transaction(async (tx) => {
        await tx.query(
          `INSERT INTO staff_profiles (
            id, staff_type, full_name, position_id, user_id, department, subject_area,
            nip, nuptk, photo_media_id, photo_focal_point, bio_id, bio_en,
            message_id, message_en, status, is_active, is_visible, sort_order,
            change_status, created_by_id, updated_by_id, reviewer_id, published_at
          ) VALUES (
            $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15,
            $16, $17, $18, $19, 'NONE', $20, $20, $21,
            CASE WHEN $22::boolean THEN NOW() ELSE NULL END
          )`,
          [
            id,
            d.staffType,
            d.fullName,
            d.positionId ?? null,
            d.userId ?? null,
            d.department ?? null,
            d.subjectArea ?? null,
            d.nip ?? null,
            d.nuptk ?? null,
            d.photoMediaId ?? null,
            d.photoFocalPoint,
            d.bioId ?? null,
            d.bioEn ?? null,
            d.messageId ?? null,
            d.messageEn ?? null,
            status,
            d.isActive,
            isPublishing ? d.isVisible : false,
            d.sortOrder,
            actor.id,
            isPublishing ? actor.id : null,
            isPublishing,
          ]
        );
        await writeAuditLog(tx, {
          actorUserId: actor.id,
          actorEmail: actor.email,
          action: 'gtk.profile.create',
          entityType: 'staff_profile',
          entityId: id,
          status: 'SUCCESS',
          ...extractRequestMeta(req),
          metadata: { fullName: d.fullName, staffType: d.staffType, status },
        });
      });

      res.status(201).json({ id, status });
    } catch (error) {
      console.error('[ZENPRO 10.2B] Create GTK profile error:', error);
      res.status(500).json({ error: { code: 'GTK_CREATE_ERROR', message: 'Gagal membuat profil GTK.' } });
    }
  });

  router.patch('/profiles/:id', async (req: AuthenticatedRequest, res) => {
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: { code: 'INVALID_ID', message: 'ID profil GTK tidak valid.' } });
      return;
    }

    const parsed = gtkProfilePatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Pembaruan profil GTK tidak valid.' },
      });
      return;
    }

    try {
      const existing = await db.query<{
        id: string;
        staff_type: string;
        full_name: string;
        position_id: string | null;
        user_id: string | null;
        created_by_id: string | null;
        department: string | null;
        subject_area: string | null;
        nip: string | null;
        nuptk: string | null;
        photo_media_id: string | null;
        photo_focal_point: string;
        bio_id: string | null;
        bio_en: string | null;
        message_id: string | null;
        message_en: string | null;
        status: string;
        is_active: boolean;
        is_visible: boolean;
        sort_order: number;
      }>(
        `SELECT id, staff_type, full_name, position_id, user_id, created_by_id,
                department, subject_area, nip, nuptk, photo_media_id, photo_focal_point,
                bio_id, bio_en, message_id, message_en, status, is_active, is_visible, sort_order
         FROM staff_profiles WHERE id = $1 AND deleted_at IS NULL`,
        [idCheck.data]
      );
      if (existing.rows.length === 0) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Profil GTK tidak ditemukan.' } });
        return;
      }

      const cur = existing.rows[0];
      const actor = req.auth!.user;
      const perms = actor.permissions;
      const canEditAll = hasAnyPermission(perms, ['gtk.edit_all', 'school_profile.manage']);
      const canEditOwn = hasAnyPermission(perms, ['gtk.edit_own']);
      const canPublish = hasAnyPermission(perms, ['gtk.publish', 'school_profile.manage']);
      const canManageOrder = hasAnyPermission(perms, ['gtk.manage_order', 'gtk.edit_all', 'school_profile.manage']);
      const isOwner = cur.user_id === actor.id || cur.created_by_id === actor.id;

      if (!canEditAll && !(canEditOwn && isOwner)) {
        await writeAuditLog(db, {
          actorUserId: actor.id,
          actorEmail: actor.email,
          action: 'gtk.profile.update',
          entityType: 'staff_profile',
          entityId: cur.id,
          status: 'DENIED',
          ...extractRequestMeta(req),
          metadata: { reason: 'NOT_OWNER_OR_NO_EDIT_ALL' },
        });
        res.status(403).json({
          error: {
            code: 'FORBIDDEN',
            message: 'Anda hanya dapat memperbarui profil GTK milik Anda sendiri.',
          },
        });
        return;
      }

      const d = parsed.data;

      // Safe moderation path: when an owner WITHOUT publish rights edits an already-PUBLISHED profile,
      // preserve the live published data untouched and store proposed edits in pending_changes_json.
      if (!canEditAll && !canPublish && cur.status === 'PUBLISHED') {
        const pendingChanges: GtkPendingChanges = {
          ...(d.fullName !== undefined ? { fullName: d.fullName } : {}),
          ...(d.positionId !== undefined ? { positionId: d.positionId } : {}),
          ...(d.department !== undefined ? { department: d.department } : {}),
          ...(d.subjectArea !== undefined ? { subjectArea: d.subjectArea } : {}),
          ...(d.photoMediaId !== undefined ? { photoMediaId: d.photoMediaId } : {}),
          ...(d.photoFocalPoint !== undefined ? { photoFocalPoint: d.photoFocalPoint } : {}),
          ...(d.bioId !== undefined ? { bioId: d.bioId } : {}),
          ...(d.bioEn !== undefined ? { bioEn: d.bioEn } : {}),
          ...(d.messageId !== undefined ? { messageId: d.messageId } : {}),
          ...(d.messageEn !== undefined ? { messageEn: d.messageEn } : {}),
          submittedAt: new Date().toISOString(),
          submittedByEmail: actor.email,
        };

        await db.transaction(async (tx) => {
          await tx.query(
            `UPDATE staff_profiles
             SET pending_changes_json = $1::jsonb,
                 change_status = 'PENDING_REVIEW',
                 rejection_reason = NULL,
                 updated_by_id = $2,
                 updated_at = NOW()
             WHERE id = $3`,
            [JSON.stringify(pendingChanges), actor.id, cur.id]
          );
          await writeAuditLog(tx, {
            actorUserId: actor.id,
            actorEmail: actor.email,
            action: 'gtk.profile.change_requested',
            entityType: 'staff_profile',
            entityId: cur.id,
            status: 'SUCCESS',
            ...extractRequestMeta(req),
            metadata: { fields: Object.keys(pendingChanges) },
          });
        });

        res.json({
          ok: true,
          mode: 'PENDING_CHANGE_REQUEST',
          changeStatus: 'PENDING_REVIEW',
          message: 'Pengajuan perubahan profil Anda telah dikirim untuk ditinjau Pengelola Konten. Profil publik saat ini tetap terjaga sampai disetujui.',
        });
        return;
      }

      if (d.submitAction === 'PUBLISHED' && !canPublish) {
        res.status(403).json({
          error: { code: 'PUBLISH_FORBIDDEN', message: 'Anda tidak memiliki izin menerbitkan profil GTK.' },
        });
        return;
      }

      const nextStatus: EditorialStatus = d.submitAction
        ? d.submitAction
        : (cur.status as EditorialStatus);
      const isPublishing = nextStatus === 'PUBLISHED';

      await db.transaction(async (tx) => {
        await tx.query(
          `UPDATE staff_profiles
           SET staff_type = $1,
               full_name = $2,
               position_id = $3,
               user_id = $4,
               department = $5,
               subject_area = $6,
               nip = $7,
               nuptk = $8,
               photo_media_id = $9,
               photo_focal_point = $10,
               bio_id = $11,
               bio_en = $12,
               message_id = $13,
               message_en = $14,
               status = $15,
               is_active = $16,
               is_visible = $17,
               sort_order = $18,
               updated_by_id = $19,
               published_at = CASE WHEN $20::boolean THEN COALESCE(published_at, NOW()) ELSE published_at END,
               updated_at = NOW()
           WHERE id = $21`,
          [
            canEditAll ? (d.staffType ?? cur.staff_type) : cur.staff_type,
            d.fullName ?? cur.full_name,
            d.positionId !== undefined ? d.positionId : cur.position_id,
            canEditAll ? (d.userId !== undefined ? d.userId : cur.user_id) : cur.user_id,
            d.department !== undefined ? d.department : cur.department,
            d.subjectArea !== undefined ? d.subjectArea : cur.subject_area,
            canEditAll ? (d.nip !== undefined ? d.nip : cur.nip) : cur.nip,
            canEditAll ? (d.nuptk !== undefined ? d.nuptk : cur.nuptk) : cur.nuptk,
            d.photoMediaId !== undefined ? d.photoMediaId : cur.photo_media_id,
            d.photoFocalPoint ?? cur.photo_focal_point,
            d.bioId !== undefined ? d.bioId : cur.bio_id,
            d.bioEn !== undefined ? d.bioEn : cur.bio_en,
            d.messageId !== undefined ? d.messageId : cur.message_id,
            d.messageEn !== undefined ? d.messageEn : cur.message_en,
            nextStatus,
            canEditAll ? (d.isActive ?? cur.is_active) : cur.is_active,
            canManageOrder ? (d.isVisible ?? cur.is_visible) : cur.is_visible,
            canManageOrder ? (d.sortOrder ?? cur.sort_order) : cur.sort_order,
            actor.id,
            isPublishing,
            cur.id,
          ]
        );
        await writeAuditLog(tx, {
          actorUserId: actor.id,
          actorEmail: actor.email,
          action: 'gtk.profile.update',
          entityType: 'staff_profile',
          entityId: cur.id,
          status: 'SUCCESS',
          ...extractRequestMeta(req),
          metadata: { nextStatus },
        });
      });

      res.json({ ok: true, mode: 'DIRECT_UPDATE', status: nextStatus });
    } catch (error) {
      console.error('[ZENPRO 10.2B] Update GTK profile error:', error);
      res.status(500).json({ error: { code: 'GTK_UPDATE_ERROR', message: 'Gagal memperbarui profil GTK.' } });
    }
  });

  router.post('/profiles/:id/submit', async (req: AuthenticatedRequest, res) => {
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: { code: 'INVALID_ID', message: 'ID profil GTK tidak valid.' } });
      return;
    }

    try {
      const existing = await db.query<{
        id: string;
        user_id: string | null;
        created_by_id: string | null;
        status: string;
      }>('SELECT id, user_id, created_by_id, status FROM staff_profiles WHERE id = $1 AND deleted_at IS NULL', [
        idCheck.data,
      ]);
      if (existing.rows.length === 0) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Profil GTK tidak ditemukan.' } });
        return;
      }
      const cur = existing.rows[0];
      const actor = req.auth!.user;
      const canEditAll = hasAnyPermission(actor.permissions, ['gtk.edit_all', 'school_profile.manage']);
      const isOwner = cur.user_id === actor.id || cur.created_by_id === actor.id;
      if (!canEditAll && !(hasAnyPermission(actor.permissions, ['gtk.edit_own']) && isOwner)) {
        res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Tidak memiliki izin mengajukan profil ini.' } });
        return;
      }

      await db.transaction(async (tx) => {
        await tx.query(
          `UPDATE staff_profiles
           SET status = 'PENDING_REVIEW', rejection_reason = NULL, updated_by_id = $1, updated_at = NOW()
           WHERE id = $2`,
          [actor.id, cur.id]
        );
        await writeAuditLog(tx, {
          actorUserId: actor.id,
          actorEmail: actor.email,
          action: 'gtk.profile.submit',
          entityType: 'staff_profile',
          entityId: cur.id,
          status: 'SUCCESS',
          ...extractRequestMeta(req),
        });
      });
      res.json({ ok: true, status: 'PENDING_REVIEW' });
    } catch (error) {
      console.error('[ZENPRO 10.2B] Submit GTK profile error:', error);
      res.status(500).json({ error: { code: 'GTK_SUBMIT_ERROR', message: 'Gagal mengajukan profil GTK.' } });
    }
  });

  router.post('/profiles/:id/review', async (req: AuthenticatedRequest, res) => {
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: { code: 'INVALID_ID', message: 'ID profil GTK tidak valid.' } });
      return;
    }

    const perms = req.auth!.user.permissions;
    const canReview = hasAnyPermission(perms, ['gtk.review', 'gtk.publish', 'school_profile.manage']);
    const canPublish = hasAnyPermission(perms, ['gtk.publish', 'school_profile.manage']);

    if (!canReview) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Anda tidak memiliki izin meninjau profil GTK.' } });
      return;
    }

    const parsed = gtkReviewSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Keputusan peninjauan tidak valid.' } });
      return;
    }

    if (parsed.data.decision === 'APPROVE_PUBLISH' && !canPublish) {
      res.status(403).json({
        error: { code: 'PUBLISH_FORBIDDEN', message: 'Anda tidak memiliki izin menerbitkan profil GTK.' },
      });
      return;
    }

    if (parsed.data.decision === 'REJECT' && (!parsed.data.reason || parsed.data.reason.length < 3)) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: 'Catatan penolakan minimal 3 karakter.' },
      });
      return;
    }

    try {
      const existing = await db.query<{
        id: string;
        full_name: string;
        position_id: string | null;
        department: string | null;
        subject_area: string | null;
        photo_media_id: string | null;
        photo_focal_point: string;
        bio_id: string | null;
        bio_en: string | null;
        message_id: string | null;
        message_en: string | null;
        status: string;
        change_status: string;
        pending_changes_json: unknown;
      }>(
        `SELECT id, full_name, position_id, department, subject_area, photo_media_id, photo_focal_point,
                bio_id, bio_en, message_id, message_en, status, change_status, pending_changes_json
         FROM staff_profiles WHERE id = $1 AND deleted_at IS NULL`,
        [idCheck.data]
      );
      if (existing.rows.length === 0) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Profil GTK tidak ditemukan.' } });
        return;
      }

      const cur = existing.rows[0];
      const actor = req.auth!.user;
      const pending = parseJsonNullable<GtkPendingChanges>(cur.pending_changes_json);

      await db.transaction(async (tx) => {
        if (parsed.data.decision === 'APPROVE_PUBLISH') {
          if (cur.change_status === 'PENDING_REVIEW' && pending) {
            await tx.query(
              `UPDATE staff_profiles
               SET full_name = $1,
                   position_id = $2,
                   department = $3,
                   subject_area = $4,
                   photo_media_id = $5,
                   photo_focal_point = $6,
                   bio_id = $7,
                   bio_en = $8,
                   message_id = $9,
                   message_en = $10,
                   status = 'PUBLISHED',
                   is_active = TRUE,
                   is_visible = TRUE,
                   pending_changes_json = NULL,
                   change_status = 'NONE',
                   rejection_reason = NULL,
                   reviewer_id = $11,
                   published_at = COALESCE(published_at, NOW()),
                   updated_at = NOW()
               WHERE id = $12`,
              [
                pending.fullName ?? cur.full_name,
                pending.positionId !== undefined ? pending.positionId : cur.position_id,
                pending.department !== undefined ? pending.department : cur.department,
                pending.subjectArea !== undefined ? pending.subjectArea : cur.subject_area,
                pending.photoMediaId !== undefined ? pending.photoMediaId : cur.photo_media_id,
                pending.photoFocalPoint ?? cur.photo_focal_point,
                pending.bioId !== undefined ? pending.bioId : cur.bio_id,
                pending.bioEn !== undefined ? pending.bioEn : cur.bio_en,
                pending.messageId !== undefined ? pending.messageId : cur.message_id,
                pending.messageEn !== undefined ? pending.messageEn : cur.message_en,
                actor.id,
                cur.id,
              ]
            );
          } else {
            await tx.query(
              `UPDATE staff_profiles
               SET status = 'PUBLISHED',
                   is_active = TRUE,
                   is_visible = TRUE,
                   rejection_reason = NULL,
                   reviewer_id = $1,
                   published_at = COALESCE(published_at, NOW()),
                   updated_at = NOW()
               WHERE id = $2`,
              [actor.id, cur.id]
            );
          }
        } else if (parsed.data.decision === 'REJECT') {
          if (cur.change_status === 'PENDING_REVIEW') {
            await tx.query(
              `UPDATE staff_profiles
               SET change_status = 'REJECTED',
                   rejection_reason = $1,
                   reviewer_id = $2,
                   updated_at = NOW()
               WHERE id = $3`,
              [parsed.data.reason!, actor.id, cur.id]
            );
          } else {
            await tx.query(
              `UPDATE staff_profiles
               SET status = 'REJECTED',
                   is_visible = FALSE,
                   rejection_reason = $1,
                   reviewer_id = $2,
                   updated_at = NOW()
               WHERE id = $3`,
              [parsed.data.reason!, actor.id, cur.id]
            );
          }
        } else {
          await tx.query(
            `UPDATE staff_profiles
             SET status = 'ARCHIVED',
                 is_visible = FALSE,
                 is_active = FALSE,
                 reviewer_id = $1,
                 updated_at = NOW()
             WHERE id = $2`,
            [actor.id, cur.id]
          );
        }

        await writeAuditLog(tx, {
          actorUserId: actor.id,
          actorEmail: actor.email,
          action: `gtk.profile.${parsed.data.decision.toLowerCase()}`,
          entityType: 'staff_profile',
          entityId: cur.id,
          status: 'SUCCESS',
          ...extractRequestMeta(req),
          metadata: {
            hadPendingChanges: cur.change_status === 'PENDING_REVIEW',
            reason: parsed.data.reason || null,
          },
        });
      });

      res.json({ ok: true, decision: parsed.data.decision });
    } catch (error) {
      console.error('[ZENPRO 10.2B] Review GTK profile error:', error);
      res.status(500).json({ error: { code: 'GTK_REVIEW_ERROR', message: 'Gagal memproses peninjauan GTK.' } });
    }
  });

  router.delete('/profiles/:id', async (req: AuthenticatedRequest, res) => {
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: { code: 'INVALID_ID', message: 'ID profil GTK tidak valid.' } });
      return;
    }

    try {
      const existing = await db.query<{
        id: string;
        user_id: string | null;
        created_by_id: string | null;
        status: string;
      }>('SELECT id, user_id, created_by_id, status FROM staff_profiles WHERE id = $1 AND deleted_at IS NULL', [
        idCheck.data,
      ]);
      if (existing.rows.length === 0) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Profil GTK tidak ditemukan.' } });
        return;
      }

      const cur = existing.rows[0];
      const actor = req.auth!.user;
      const canDeleteAll = hasAnyPermission(actor.permissions, ['gtk.delete_all', 'school_profile.manage']);
      const canDeleteOwn = hasAnyPermission(actor.permissions, ['gtk.delete_own']);
      const isOwner = cur.user_id === actor.id || cur.created_by_id === actor.id;

      if (!canDeleteAll && !(canDeleteOwn && isOwner && cur.status !== 'PUBLISHED')) {
        res.status(403).json({
          error: { code: 'FORBIDDEN', message: 'Anda tidak memiliki izin menghapus profil GTK ini.' },
        });
        return;
      }

      await db.transaction(async (tx) => {
        await tx.query('UPDATE staff_profiles SET deleted_at = NOW(), updated_at = NOW() WHERE id = $1', [cur.id]);
        await writeAuditLog(tx, {
          actorUserId: actor.id,
          actorEmail: actor.email,
          action: 'gtk.profile.delete',
          entityType: 'staff_profile',
          entityId: cur.id,
          status: 'SUCCESS',
          ...extractRequestMeta(req),
        });
      });

      res.json({ ok: true });
    } catch (error) {
      console.error('[ZENPRO 10.2B] Delete GTK profile error:', error);
      res.status(500).json({ error: { code: 'GTK_DELETE_ERROR', message: 'Gagal menghapus profil GTK.' } });
    }
  });

  return router;
}

// ============================================================================
// 3. CHAPTERS & MEMORIES ALUMNI — PUBLIC ROUTER (/api/v1/public/alumni)
// ============================================================================

const alumniPhotoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
});

function createAlumniChallengeToken(secret: string): { prompt: string; challengeToken: string; expectedAnswer: number } {
  const a = crypto.randomInt(2, 10);
  const b = crypto.randomInt(1, 9);
  const expectedAnswer = a + b;
  const expiresAt = Date.now() + 30 * 60 * 1000;
  const nonce = crypto.randomBytes(8).toString('hex');
  const payload = `${expectedAnswer}.${expiresAt}.${nonce}`;
  const sig = crypto.createHmac('sha256', secret).update(`alumni_challenge:${payload}`).digest('hex');
  return {
    prompt: `Berapa hasil ${a} + ${b}?`,
    challengeToken: Buffer.from(`${payload}.${sig}`).toString('base64url'),
    expectedAnswer,
  };
}

function verifyAlumniChallengeToken(
  secret: string,
  token: string,
  answerRaw: unknown
): { valid: boolean; reason?: string } {
  const answer = Number.parseInt(String(answerRaw ?? '').trim(), 10);
  if (!Number.isInteger(answer)) {
    return { valid: false, reason: 'Jawaban verifikasi anti-spam tidak valid.' };
  }
  try {
    const decoded = Buffer.from(token, 'base64url').toString('utf8');
    const parts = decoded.split('.');
    if (parts.length !== 4) return { valid: false, reason: 'Token verifikasi tidak valid.' };
    const [expectedStr, expiresStr, nonce, sig] = parts;
    const payload = `${expectedStr}.${expiresStr}.${nonce}`;
    const expectedSig = crypto.createHmac('sha256', secret).update(`alumni_challenge:${payload}`).digest('hex');
    const sigBuf = Buffer.from(sig, 'hex');
    const expBuf = Buffer.from(expectedSig, 'hex');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return { valid: false, reason: 'Token verifikasi tidak valid.' };
    }
    if (Date.now() > Number.parseInt(expiresStr, 10)) {
      return { valid: false, reason: 'Verifikasi telah kedaluwarsa. Muat ulang pertanyaan verifikasi.' };
    }
    if (Number.parseInt(expectedStr, 10) !== answer) {
      return { valid: false, reason: 'Jawaban verifikasi keamanan salah. Silakan coba lagi.' };
    }
    return { valid: true };
  } catch {
    return { valid: false, reason: 'Token verifikasi tidak valid.' };
  }
}

export function createPublicAlumniRouter(db: DbClient, config: AppConfig): Router {
  const router = Router();
  const storage = new LocalStorageDriver(config.storageLocalRoot);

  const submitLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: 15,
    keyPrefix: 'alumni_public_submit',
  });

  router.get('/', async (req, res) => {
    try {
      const category = String(req.query.category || '').trim();
      const batchYear = Number.parseInt(String(req.query.batchYear || ''), 10);
      const limit = Math.max(1, Math.min(60, Number.parseInt(String(req.query.limit || '24'), 10) || 24));

      const conditions = [`a.status = 'PUBLISHED'`, `a.is_visible = TRUE`, `a.deleted_at IS NULL`];
      const params: unknown[] = [];

      if (category.length > 0 && category !== 'ALL') {
        params.push(category);
        conditions.push(`a.category = $${params.length}`);
      }
      if (Number.isInteger(batchYear) && batchYear >= 1950) {
        params.push(batchYear);
        conditions.push(`a.batch_year = $${params.length}`);
      }
      params.push(limit);

      const rows = await db.query<{
        id: string;
        alumni_name: string;
        photo_media_id: string | null;
        media_vis: string | null;
        photo_focal_point: string | null;
        batch_year: number;
        graduation_year: number | null;
        category: string;
        message: string;
        is_featured: boolean;
        published_at: Date | string | null;
      }>(
        `SELECT a.id, a.alumni_name, a.photo_media_id, m.visibility AS media_vis,
                a.photo_focal_point, a.batch_year, a.graduation_year, a.category,
                a.message, a.is_featured, a.published_at
         FROM alumni_memories a
         LEFT JOIN media_assets m ON m.id = a.photo_media_id AND m.deleted_at IS NULL
         WHERE ${conditions.join(' AND ')}
         ORDER BY a.is_featured DESC, a.display_order ASC, a.published_at DESC NULLS LAST, a.created_at DESC
         LIMIT $${params.length}`,
        params
      );

      const items: PublicAlumniMemory[] = rows.rows.map((r) => ({
        id: r.id,
        alumniName: r.alumni_name,
        photoUrl: r.photo_media_id && r.media_vis === 'PUBLIC' ? getPublicMediaUrl(r.photo_media_id, 'PUBLIC') : null,
        photoFocalPoint: normalizeProfileFocalPoint(r.photo_focal_point),
        batchYear: r.batch_year,
        graduationYear: r.graduation_year,
        category: r.category,
        message: r.message,
        isFeatured: r.is_featured,
        publishedAt: r.published_at ? new Date(r.published_at).toISOString() : null,
      }));

      res.json({ items, categories: ALUMNI_CATEGORIES });
    } catch (error) {
      console.error('[ZENPRO 10.2B] Public alumni list error:', error);
      res.status(500).json({ error: { code: 'PUBLIC_ALUMNI_ERROR', message: 'Gagal memuat kenangan alumni.' } });
    }
  });

  router.get('/challenge', (_req, res) => {
    const ch = createAlumniChallengeToken(config.sessionSecret);
    res.json({ prompt: ch.prompt, challengeToken: ch.challengeToken });
  });

  router.post(
    '/submit',
    submitLimiter,
    (req: Request, res: Response, next: NextFunction) => {
      const contentType = String(req.headers['content-type'] || '');
      if (contentType.includes('multipart/form-data')) {
        alumniPhotoUpload.single('photo')(req, res, (err: unknown) => {
          if (err) {
            const msg =
              err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE'
                ? 'Ukuran foto profil maksimal 5 MB.'
                : 'Gagal memproses berkas foto yang diunggah.';
            res.status(400).json({ error: { code: 'UPLOAD_ERROR', message: msg } });
            return;
          }
          next();
        });
        return;
      }
      next();
    },
    async (req: Request, res: Response) => {
      const body = (req.body || {}) as Record<string, unknown>;

      // 1. Validate core payload + honeypot
      const validated = validateAlumniSubmissionInput({
        alumniName: body.alumniName,
        batchYear: body.batchYear,
        graduationYear: body.graduationYear,
        category: body.category,
        message: body.message,
        honeypot: body.website ?? body.honeypot,
        photoFocalPoint: body.photoFocalPoint,
      });

      if (!validated.valid) {
        res.status(400).json({ error: { code: validated.code, message: validated.reason } });
        return;
      }

      // 2. Verify anti-bot arithmetic challenge
      const challengeToken = String(body.challengeToken || '').trim();
      const challengeAnswer = body.challengeAnswer;
      if (!challengeToken) {
        res.status(400).json({
          error: { code: 'CHALLENGE_REQUIRED', message: 'Verifikasi keamanan wajib diisi sebelum mengirim.' },
        });
        return;
      }
      const challengeCheck = verifyAlumniChallengeToken(config.sessionSecret, challengeToken, challengeAnswer);
      if (!challengeCheck.valid) {
        res.status(400).json({
          error: { code: 'CHALLENGE_INVALID', message: challengeCheck.reason || 'Verifikasi keamanan gagal.' },
        });
        return;
      }

      try {
        let photoMediaId: string | null = null;
        const uploadedFile = req.file;

        if (uploadedFile) {
          // Strict magic-byte + MIME + Sharp image validation (reuses Media Library standard)
          const imgCheck = await validateBrandImage(
            uploadedFile.buffer,
            uploadedFile.originalname,
            uploadedFile.mimetype
          );
          if (!imgCheck.valid) {
            res.status(400).json({ error: { code: 'INVALID_IMAGE', message: imgCheck.reason } });
            return;
          }

          // Re-encode & optimize portrait via Sharp (auto-orient, cap dimensions, strip EXIF)
          const optimizedBuffer = await sharp(uploadedFile.buffer)
            .rotate()
            .resize(800, 800, { fit: 'inside', withoutEnlargement: true })
            .webp({ quality: 84 })
            .toBuffer();

          const assetId = crypto.randomUUID();
          const storageKey = buildStorageKey('PUBLIC', assetId, 'webp');
          const checksum = crypto.createHash('sha256').update(optimizedBuffer).digest('hex');

          await storage.save(storageKey, optimizedBuffer);

          await db.query(
            `INSERT INTO media_assets (
              id, storage_driver, visibility, original_filename, storage_key,
              mime_type, size_bytes, checksum_sha256,
              alt_text_id, alt_text_en, uploaded_by_id
            ) VALUES ($1, $2, 'PUBLIC', $3, $4, 'image/webp', $5, $6, $7, $8, NULL)`,
            [
              assetId,
              storage.driverName,
              sanitizeOriginalFilename(uploadedFile.originalname.replace(/\.[^.]+$/, '.webp')),
              storageKey,
              optimizedBuffer.length,
              checksum,
              `Foto profil alumni ${validated.data.alumniName}`.slice(0, 255),
              `Alumni profile photo of ${validated.data.alumniName}`.slice(0, 255),
            ]
          );
          photoMediaId = assetId;
        }

        const memoryId = crypto.randomUUID();
        const meta = extractRequestMeta(req);
        const ipHash = crypto
          .createHmac('sha256', config.sessionSecret)
          .update(meta.ipAddress || 'unknown')
          .digest('hex');

        await db.transaction(async (tx) => {
          await tx.query(
            `INSERT INTO alumni_memories (
              id, alumni_name, photo_media_id, photo_focal_point, batch_year,
              graduation_year, category, message, source_channel, status,
              is_visible, is_featured, display_order, submitter_ip_hash
            ) VALUES (
              $1, $2, $3, $4, $5, $6, $7, $8, 'PUBLIC_FORM', 'PENDING_REVIEW',
              TRUE, FALSE, 0, $9
            )`,
            [
              memoryId,
              validated.data.alumniName,
              photoMediaId,
              validated.data.photoFocalPoint,
              validated.data.batchYear,
              validated.data.graduationYear,
              validated.data.category,
              validated.data.message,
              ipHash,
            ]
          );

          await writeAuditLog(tx, {
            actorUserId: null,
            actorEmail: null,
            action: 'alumni.public.submit',
            entityType: 'alumni_memory',
            entityId: memoryId,
            status: 'SUCCESS',
            ...meta,
            metadata: {
              batchYear: validated.data.batchYear,
              category: validated.data.category,
              hasPhoto: Boolean(photoMediaId),
            },
          });
        });

        res.status(201).json({
          id: memoryId,
          status: 'PENDING_REVIEW',
          message:
            'Terima kasih! Kenangan Anda telah diterima dan sedang menunggu moderasi pengelola sekolah sebelum diterbitkan.',
        });
      } catch (error) {
        console.error('[ZENPRO 10.2B] Public alumni submit error:', error);
        res.status(500).json({
          error: { code: 'ALUMNI_SUBMIT_ERROR', message: 'Gagal menyimpan kiriman kenangan alumni.' },
        });
      }
    }
  );

  return router;
}

// ============================================================================
// 4. CHAPTERS & MEMORIES ALUMNI — ADMIN ROUTER (/api/v1/admin/alumni)
// ============================================================================

const adminAlumniCreateSchema = z.object({
  alumniName: z.string().trim().min(2, 'Nama alumni minimal 2 karakter.').max(160),
  photoMediaId: uuidSchema.nullable().optional(),
  photoFocalPoint: focalPointSchema.optional().default('top'),
  batchYear: z.number().int().min(1950).max(new Date().getFullYear() + 1),
  graduationYear: z.number().int().min(1950).max(new Date().getFullYear() + 1).nullable().optional(),
  category: z.string().trim().min(2).max(80).default('Pesan dan Kesan'),
  message: z.string().trim().min(10, 'Isi pesan minimal 10 karakter.').max(1500),
  isVisible: z.boolean().optional().default(true),
  isFeatured: z.boolean().optional().default(false),
  displayOrder: z.number().int().min(0).max(9999).optional().default(0),
  submitAction: z.enum(['DRAFT', 'PENDING_REVIEW', 'PUBLISHED']).optional().default('DRAFT'),
});

const adminAlumniPatchSchema = adminAlumniCreateSchema.partial();

const alumniModerateSchema = z.object({
  decision: z.enum(['APPROVE_PUBLISH', 'REJECT', 'ARCHIVE', 'RESTORE_DRAFT']),
  moderationNote: z.string().trim().max(1000).optional(),
});

export function createAdminAlumniRouter(db: DbClient): Router {
  const router = Router();
  router.use(requireAuth(db));
  router.use(requireCsrf(db));

  const hasAlumniAccess = (perms: readonly string[]) =>
    hasAnyPermission(perms, ['alumni.view', 'alumni.review', 'alumni.publish', 'alumni.delete']);

  router.get('/summary', async (req: AuthenticatedRequest, res) => {
    if (!hasAlumniAccess(req.auth!.user.permissions)) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Akses Alumni ditolak.' } });
      return;
    }
    try {
      const r = await db.query<{
        total_count: string;
        pending_count: string;
        published_count: string;
        rejected_count: string;
        archived_count: string;
      }>(
        `SELECT
           COUNT(*)::text AS total_count,
           COUNT(*) FILTER (WHERE status = 'PENDING_REVIEW')::text AS pending_count,
           COUNT(*) FILTER (WHERE status = 'PUBLISHED')::text AS published_count,
           COUNT(*) FILTER (WHERE status = 'REJECTED')::text AS rejected_count,
           COUNT(*) FILTER (WHERE status = 'ARCHIVED')::text AS archived_count
         FROM alumni_memories
         WHERE deleted_at IS NULL`
      );
      const row = r.rows[0];
      res.json({
        totalCount: Number.parseInt(row?.total_count || '0', 10),
        pendingCount: Number.parseInt(row?.pending_count || '0', 10),
        publishedCount: Number.parseInt(row?.published_count || '0', 10),
        rejectedCount: Number.parseInt(row?.rejected_count || '0', 10),
        archivedCount: Number.parseInt(row?.archived_count || '0', 10),
      });
    } catch (error) {
      console.error('[ZENPRO 10.2B] Alumni summary error:', error);
      res.status(500).json({ error: { code: 'ALUMNI_SUMMARY_ERROR', message: 'Gagal memuat ringkasan alumni.' } });
    }
  });

  router.get('/', async (req: AuthenticatedRequest, res) => {
    if (!hasAlumniAccess(req.auth!.user.permissions)) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Anda tidak memiliki izin melihat data alumni.' } });
      return;
    }

    try {
      const status = String(req.query.status || '').toUpperCase();
      const category = String(req.query.category || '').trim();
      const search = String(req.query.search || '').trim();

      const conditions = ['a.deleted_at IS NULL'];
      const params: unknown[] = [];

      if (['DRAFT', 'PENDING_REVIEW', 'PUBLISHED', 'REJECTED', 'ARCHIVED'].includes(status)) {
        params.push(status);
        conditions.push(`a.status = $${params.length}`);
      }
      if (category.length > 0 && category !== 'ALL') {
        params.push(category);
        conditions.push(`a.category = $${params.length}`);
      }
      if (search.length > 0) {
        params.push(`%${search}%`);
        conditions.push(
          `(a.alumni_name ILIKE $${params.length} OR a.message ILIKE $${params.length} OR CAST(a.batch_year AS TEXT) ILIKE $${params.length})`
        );
      }

      const rows = await db.query<{
        id: string;
        alumni_name: string;
        photo_media_id: string | null;
        media_vis: string | null;
        photo_focal_point: string | null;
        batch_year: number;
        graduation_year: number | null;
        category: string;
        message: string;
        source_channel: string;
        status: string;
        moderation_note: string | null;
        is_visible: boolean;
        is_featured: boolean;
        display_order: number;
        reviewer_email: string | null;
        published_at: Date | string | null;
        created_at: Date | string;
        updated_at: Date | string;
      }>(
        `SELECT a.id, a.alumni_name, a.photo_media_id, m.visibility AS media_vis,
                a.photo_focal_point, a.batch_year, a.graduation_year, a.category,
                a.message, a.source_channel, a.status, a.moderation_note,
                a.is_visible, a.is_featured, a.display_order,
                u.email AS reviewer_email, a.published_at, a.created_at, a.updated_at
         FROM alumni_memories a
         LEFT JOIN media_assets m ON m.id = a.photo_media_id AND m.deleted_at IS NULL
         LEFT JOIN users u ON u.id = a.reviewer_id
         WHERE ${conditions.join(' AND ')}
         ORDER BY
           CASE WHEN a.status = 'PENDING_REVIEW' THEN 0 ELSE 1 END,
           a.is_featured DESC, a.display_order ASC, a.created_at DESC
         LIMIT 200`,
        params
      );

      const items: AlumniMemoryItem[] = rows.rows.map((r) => ({
        id: r.id,
        alumniName: r.alumni_name,
        photoMediaId: r.photo_media_id,
        photoUrl: r.photo_media_id && r.media_vis === 'PUBLIC' ? getPublicMediaUrl(r.photo_media_id, 'PUBLIC') : null,
        photoFocalPoint: normalizeProfileFocalPoint(r.photo_focal_point),
        batchYear: r.batch_year,
        graduationYear: r.graduation_year,
        category: r.category,
        message: r.message,
        sourceChannel: r.source_channel === 'CMS_ADMIN' ? 'CMS_ADMIN' : 'PUBLIC_FORM',
        status: (r.status as EditorialStatus) || 'PENDING_REVIEW',
        moderationNote: r.moderation_note,
        isVisible: r.is_visible,
        isFeatured: r.is_featured,
        displayOrder: r.display_order,
        reviewerEmail: r.reviewer_email,
        publishedAt: r.published_at ? new Date(r.published_at).toISOString() : null,
        createdAt: new Date(r.created_at).toISOString(),
        updatedAt: new Date(r.updated_at).toISOString(),
      }));

      res.json({ items, categories: ALUMNI_CATEGORIES });
    } catch (error) {
      console.error('[ZENPRO 10.2B] Admin alumni list error:', error);
      res.status(500).json({ error: { code: 'ALUMNI_LIST_ERROR', message: 'Gagal memuat daftar kenangan alumni.' } });
    }
  });

  router.post('/', async (req: AuthenticatedRequest, res) => {
    const perms = req.auth!.user.permissions;
    const canManage = hasAnyPermission(perms, ['alumni.review', 'alumni.publish']);
    const canPublish = hasAnyPermission(perms, ['alumni.publish']);
    if (!canManage) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Tidak memiliki izin menambah kenangan alumni.' } });
      return;
    }

    const parsed = adminAlumniCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Data kenangan alumni tidak valid.' },
      });
      return;
    }

    if (parsed.data.submitAction === 'PUBLISHED' && !canPublish) {
      res.status(403).json({
        error: { code: 'PUBLISH_FORBIDDEN', message: 'Anda tidak memiliki izin menerbitkan konten alumni.' },
      });
      return;
    }

    try {
      const id = crypto.randomUUID();
      const d = parsed.data;
      const actor = req.auth!.user;
      const isPublishing = d.submitAction === 'PUBLISHED';

      await db.transaction(async (tx) => {
        await tx.query(
          `INSERT INTO alumni_memories (
            id, alumni_name, photo_media_id, photo_focal_point, batch_year,
            graduation_year, category, message, source_channel, status,
            is_visible, is_featured, display_order, reviewer_id, published_at
          ) VALUES (
            $1, $2, $3, $4, $5, $6, $7, $8, 'CMS_ADMIN', $9,
            $10, $11, $12, $13, CASE WHEN $14::boolean THEN NOW() ELSE NULL END
          )`,
          [
            id,
            sanitizePlainText(d.alumniName, 160),
            d.photoMediaId ?? null,
            d.photoFocalPoint,
            d.batchYear,
            d.graduationYear ?? null,
            sanitizePlainText(d.category, 80),
            sanitizePlainText(d.message, 1500),
            d.submitAction,
            d.isVisible,
            d.isFeatured,
            d.displayOrder,
            isPublishing ? actor.id : null,
            isPublishing,
          ]
        );
        await writeAuditLog(tx, {
          actorUserId: actor.id,
          actorEmail: actor.email,
          action: 'alumni.admin.create',
          entityType: 'alumni_memory',
          entityId: id,
          status: 'SUCCESS',
          ...extractRequestMeta(req),
          metadata: { batchYear: d.batchYear, status: d.submitAction },
        });
      });

      res.status(201).json({ id, status: d.submitAction });
    } catch (error) {
      console.error('[ZENPRO 10.2B] Admin create alumni error:', error);
      res.status(500).json({ error: { code: 'ALUMNI_CREATE_ERROR', message: 'Gagal menyimpan kenangan alumni.' } });
    }
  });

  router.patch('/:id', async (req: AuthenticatedRequest, res) => {
    if (!hasAnyPermission(req.auth!.user.permissions, ['alumni.review', 'alumni.publish'])) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Tidak memiliki izin mengedit konten alumni.' } });
      return;
    }
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: { code: 'INVALID_ID', message: 'ID kenangan alumni tidak valid.' } });
      return;
    }
    const parsed = adminAlumniPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Pembaruan data alumni tidak valid.' },
      });
      return;
    }

    try {
      const existing = await db.query<{
        alumni_name: string;
        photo_media_id: string | null;
        photo_focal_point: string;
        batch_year: number;
        graduation_year: number | null;
        category: string;
        message: string;
        is_visible: boolean;
        is_featured: boolean;
        display_order: number;
      }>(
        `SELECT alumni_name, photo_media_id, photo_focal_point, batch_year, graduation_year,
                category, message, is_visible, is_featured, display_order
         FROM alumni_memories WHERE id = $1 AND deleted_at IS NULL`,
        [idCheck.data]
      );
      if (existing.rows.length === 0) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Kenangan alumni tidak ditemukan.' } });
        return;
      }
      const cur = existing.rows[0];
      const d = parsed.data;

      await db.transaction(async (tx) => {
        await tx.query(
          `UPDATE alumni_memories
           SET alumni_name = $1,
               photo_media_id = $2,
               photo_focal_point = $3,
               batch_year = $4,
               graduation_year = $5,
               category = $6,
               message = $7,
               is_visible = $8,
               is_featured = $9,
               display_order = $10,
               updated_at = NOW()
           WHERE id = $11`,
          [
            d.alumniName !== undefined ? sanitizePlainText(d.alumniName, 160) : cur.alumni_name,
            d.photoMediaId !== undefined ? d.photoMediaId : cur.photo_media_id,
            d.photoFocalPoint ?? cur.photo_focal_point,
            d.batchYear ?? cur.batch_year,
            d.graduationYear !== undefined ? d.graduationYear : cur.graduation_year,
            d.category !== undefined ? sanitizePlainText(d.category, 80) : cur.category,
            d.message !== undefined ? sanitizePlainText(d.message, 1500) : cur.message,
            d.isVisible ?? cur.is_visible,
            d.isFeatured ?? cur.is_featured,
            d.displayOrder ?? cur.display_order,
            idCheck.data,
          ]
        );
        await writeAuditLog(tx, {
          actorUserId: req.auth!.user.id,
          actorEmail: req.auth!.user.email,
          action: 'alumni.admin.update',
          entityType: 'alumni_memory',
          entityId: idCheck.data,
          status: 'SUCCESS',
          ...extractRequestMeta(req),
        });
      });

      res.json({ ok: true });
    } catch (error) {
      console.error('[ZENPRO 10.2B] Admin update alumni error:', error);
      res.status(500).json({ error: { code: 'ALUMNI_UPDATE_ERROR', message: 'Gagal memperbarui kenangan alumni.' } });
    }
  });

  router.post('/:id/moderate', async (req: AuthenticatedRequest, res) => {
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: { code: 'INVALID_ID', message: 'ID kenangan alumni tidak valid.' } });
      return;
    }

    const perms = req.auth!.user.permissions;
    const canReview = hasAnyPermission(perms, ['alumni.review', 'alumni.publish']);
    const canPublish = hasAnyPermission(perms, ['alumni.publish']);
    if (!canReview) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Anda tidak memiliki izin memoderasi konten alumni.' } });
      return;
    }

    const parsed = alumniModerateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Keputusan moderasi tidak valid.' } });
      return;
    }

    if (parsed.data.decision === 'APPROVE_PUBLISH' && !canPublish) {
      res.status(403).json({
        error: { code: 'PUBLISH_FORBIDDEN', message: 'Anda tidak memiliki izin menerbitkan kenangan alumni.' },
      });
      return;
    }

    if (
      parsed.data.decision === 'REJECT' &&
      (!parsed.data.moderationNote || parsed.data.moderationNote.trim().length < 3)
    ) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: 'Catatan penolakan minimal 3 karakter.' },
      });
      return;
    }

    try {
      const nextStatus: EditorialStatus =
        parsed.data.decision === 'APPROVE_PUBLISH'
          ? 'PUBLISHED'
          : parsed.data.decision === 'REJECT'
            ? 'REJECTED'
            : parsed.data.decision === 'ARCHIVE'
              ? 'ARCHIVED'
              : 'DRAFT';

      const upd = await db.query(
        `UPDATE alumni_memories
         SET status = $1::text,
             is_visible = CASE WHEN $1::text = 'PUBLISHED' THEN TRUE ELSE FALSE END,
             moderation_note = $2,
             reviewer_id = $3,
             published_at = CASE WHEN $1::text = 'PUBLISHED' THEN COALESCE(published_at, NOW()) ELSE published_at END,
             updated_at = NOW()
         WHERE id = $4 AND deleted_at IS NULL`,
        [nextStatus, parsed.data.moderationNote || null, req.auth!.user.id, idCheck.data]
      );
      if (upd.rowCount === 0) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Kenangan alumni tidak ditemukan.' } });
        return;
      }

      await writeAuditLog(db, {
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        action: `alumni.moderate.${parsed.data.decision.toLowerCase()}`,
        entityType: 'alumni_memory',
        entityId: idCheck.data,
        status: 'SUCCESS',
        ...extractRequestMeta(req),
        metadata: { nextStatus, moderationNote: parsed.data.moderationNote || null },
      });

      res.json({ ok: true, status: nextStatus });
    } catch (error) {
      console.error('[ZENPRO 10.2B] Moderate alumni error:', error);
      res.status(500).json({ error: { code: 'ALUMNI_MODERATE_ERROR', message: 'Gagal memproses moderasi alumni.' } });
    }
  });

  router.delete('/:id', async (req: AuthenticatedRequest, res) => {
    if (!hasAnyPermission(req.auth!.user.permissions, ['alumni.delete'])) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Anda tidak memiliki izin menghapus konten alumni.' } });
      return;
    }
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: { code: 'INVALID_ID', message: 'ID kenangan alumni tidak valid.' } });
      return;
    }

    try {
      const upd = await db.query(
        'UPDATE alumni_memories SET deleted_at = NOW(), updated_at = NOW() WHERE id = $1 AND deleted_at IS NULL',
        [idCheck.data]
      );
      if (upd.rowCount === 0) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Kenangan alumni tidak ditemukan.' } });
        return;
      }
      await writeAuditLog(db, {
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        action: 'alumni.admin.delete',
        entityType: 'alumni_memory',
        entityId: idCheck.data,
        status: 'SUCCESS',
        ...extractRequestMeta(req),
      });
      res.json({ ok: true });
    } catch (error) {
      console.error('[ZENPRO 10.2B] Delete alumni error:', error);
      res.status(500).json({ error: { code: 'ALUMNI_DELETE_ERROR', message: 'Gagal menghapus kenangan alumni.' } });
    }
  });

  return router;
}
