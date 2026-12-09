import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import type {
  AchievementItem,
  FacilityItem,
  SchoolProfileSection,
  StaffPositionItem,
  StaffProfileItem,
  StudyProgramItem,
} from '../../shared/cmsTypes';
import type { DbClient } from '../db/client';
import {
  extractRequestMeta,
  requireAuth,
  requireCsrf,
  requirePermission,
  type AuthenticatedRequest,
} from '../middleware/auth';
import { writeAuditLog } from '../services/auditService';
import { getPublicMediaUrl } from '../storage/storageDriver';

function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
}

const updateProfileSchema = z.object({
  status: z.enum(['DRAFT', 'PUBLISHED']),
  mediaId: z.string().uuid().nullable().optional(),
  titleId: z.string().trim().min(2).max(200),
  contentId: z.string().trim().min(2).max(12000),
  titleEn: z.string().trim().max(200).default(''),
  contentEn: z.string().trim().max(12000).default(''),
});

const facilitySchema = z.object({
  slug: z.string().trim().max(140).optional(),
  mediaId: z.string().uuid().nullable().optional(),
  isVisible: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(999).default(0),
  nameId: z.string().trim().min(2).max(180),
  descriptionId: z.string().trim().min(2).max(4000),
  nameEn: z.string().trim().max(180).default(''),
  descriptionEn: z.string().trim().max(4000).default(''),
});

const achievementSchema = z.object({
  achievedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  level: z.string().trim().min(2).max(64),
  mediaId: z.string().uuid().nullable().optional(),
  isVisible: z.boolean().default(true),
  titleId: z.string().trim().min(2).max(200),
  descriptionId: z.string().trim().min(2).max(4000),
  titleEn: z.string().trim().max(200).default(''),
  descriptionEn: z.string().trim().max(4000).default(''),
});

const staffSchema = z.object({
  staffType: z.enum(['TEACHER', 'STAFF']),
  fullName: z.string().trim().min(2).max(180),
  positionId: z.string().uuid().nullable().optional(),
  department: z.string().trim().max(120).nullable().optional(),
  photoMediaId: z.string().uuid().nullable().optional(),
  bioId: z.string().trim().max(2000).nullable().optional(),
  bioEn: z.string().trim().max(2000).nullable().optional(),
  isVisible: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(999).default(0),
});

const studyProgramSchema = z.object({
  code: z.string().trim().min(2).max(32),
  slug: z.string().trim().max(140).optional(),
  coverMediaId: z.string().uuid().nullable().optional(),
  isActive: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(999).default(0),
  nameId: z.string().trim().min(2).max(180),
  summaryId: z.string().trim().min(2).max(600),
  descriptionId: z.string().trim().min(2).max(6000),
  nameEn: z.string().trim().max(180).default(''),
  summaryEn: z.string().trim().max(600).default(''),
  descriptionEn: z.string().trim().max(6000).default(''),
});

export function createAdminSchoolRouter(db: DbClient): Router {
  const router = Router();
  router.use(requireAuth(db));
  router.use(requireCsrf(db));

  // ---------- SCHOOL PROFILES ----------
  router.get('/profiles', requirePermission(db, 'dashboard.view'), async (_req, res) => {
    try {
      const rows = await db.query<{
        id: string;
        section_key: string;
        status: string;
        media_id: string | null;
        media_vis: string | null;
        updated_at: Date | string;
        title_id: string | null;
        content_id: string | null;
        title_en: string | null;
        content_en: string | null;
      }>(
        `SELECT sp.id, sp.section_key, sp.status, sp.media_id, m.visibility AS media_vis, sp.updated_at,
                ti.title AS title_id, ti.content AS content_id,
                te.title AS title_en, te.content AS content_en
         FROM school_profiles sp
         LEFT JOIN media_assets m ON m.id = sp.media_id AND m.deleted_at IS NULL
         LEFT JOIN school_profile_translations ti ON ti.profile_id = sp.id AND ti.locale = 'id'
         LEFT JOIN school_profile_translations te ON te.profile_id = sp.id AND te.locale = 'en'
         ORDER BY CASE sp.section_key
           WHEN 'HISTORY' THEN 1
           WHEN 'VISION_MISSION' THEN 2
           WHEN 'PRINCIPAL_MESSAGE' THEN 3
           ELSE 4 END`
      );
      const items: SchoolProfileSection[] = rows.rows.map((r) => ({
        id: r.id,
        sectionKey: r.section_key as SchoolProfileSection['sectionKey'],
        status: r.status === 'PUBLISHED' ? 'PUBLISHED' : 'DRAFT',
        mediaId: r.media_id,
        imageUrl: r.media_id && r.media_vis === 'PUBLIC' ? getPublicMediaUrl(r.media_id, 'PUBLIC') : null,
        titleId: r.title_id || '',
        contentId: r.content_id || '',
        titleEn: r.title_en || '',
        contentEn: r.content_en || '',
        updatedAt: new Date(r.updated_at).toISOString(),
      }));
      res.json({ items });
    } catch (error) {
      console.error('[ZENPRO SCHOOL] List profiles error:', error);
      res.status(500).json({ error: { code: 'PROFILES_ERROR', message: 'Failed to load school profiles.' } });
    }
  });

  router.put('/profiles/:sectionKey', requirePermission(db, 'school_profile.manage'), async (req: AuthenticatedRequest, res) => {
    const sectionKey = String(req.params.sectionKey || '').toUpperCase();
    if (!['HISTORY', 'VISION_MISSION', 'PRINCIPAL_MESSAGE'].includes(sectionKey)) {
      res.status(400).json({ error: { code: 'INVALID_SECTION', message: 'Invalid school profile section key.' } });
      return;
    }

    const parsed = updateProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid profile data.' },
      });
      return;
    }

    try {
      let profileId = '';
      await db.transaction(async (tx) => {
        const existing = await tx.query<{ id: string }>(
          'SELECT id FROM school_profiles WHERE section_key = $1',
          [sectionKey]
        );
        if (existing.rows.length > 0) {
          profileId = existing.rows[0].id;
          await tx.query(
            `UPDATE school_profiles
             SET status = $1,
                 media_id = $2,
                 published_at = CASE WHEN $1 = 'PUBLISHED' THEN COALESCE(published_at, NOW()) ELSE NULL END,
                 updated_at = NOW()
             WHERE id = $3`,
            [parsed.data.status, parsed.data.mediaId ?? null, profileId]
          );
        } else {
          profileId = crypto.randomUUID();
          await tx.query(
            `INSERT INTO school_profiles (id, section_key, status, media_id, published_at)
             VALUES ($1, $2, $3, $4, CASE WHEN $3 = 'PUBLISHED' THEN NOW() ELSE NULL END)`,
            [profileId, sectionKey, parsed.data.status, parsed.data.mediaId ?? null]
          );
        }

        await tx.query(
          `INSERT INTO school_profile_translations (id, profile_id, locale, title, content)
           VALUES ($1, $2, 'id', $3, $4)
           ON CONFLICT (profile_id, locale) DO UPDATE SET title = EXCLUDED.title, content = EXCLUDED.content`,
          [crypto.randomUUID(), profileId, parsed.data.titleId, parsed.data.contentId]
        );

        await tx.query(
          `INSERT INTO school_profile_translations (id, profile_id, locale, title, content)
           VALUES ($1, $2, 'en', $3, $4)
           ON CONFLICT (profile_id, locale) DO UPDATE SET title = EXCLUDED.title, content = EXCLUDED.content`,
          [crypto.randomUUID(), profileId, parsed.data.titleEn, parsed.data.contentEn]
        );

        await writeAuditLog(tx, {
          actorUserId: req.auth!.user.id,
          actorEmail: req.auth!.user.email,
          action: 'school.profile.update',
          entityType: 'school_profile',
          entityId: sectionKey,
          status: 'SUCCESS',
          ...extractRequestMeta(req),
          metadata: { status: parsed.data.status },
        });
      });

      res.json({ ok: true, id: profileId, sectionKey });
    } catch (error) {
      console.error('[ZENPRO SCHOOL] Update profile error:', error);
      res.status(500).json({ error: { code: 'PROFILE_UPDATE_ERROR', message: 'Failed to save school profile.' } });
    }
  });

  // ---------- FACILITIES ----------
  router.get('/facilities', requirePermission(db, 'dashboard.view'), async (_req, res) => {
    try {
      const rows = await db.query<{
        id: string;
        slug: string;
        media_id: string | null;
        media_vis: string | null;
        is_visible: boolean;
        sort_order: number;
        name_id: string | null;
        desc_id: string | null;
        name_en: string | null;
        desc_en: string | null;
      }>(
        `SELECT f.id, f.slug, f.media_id, m.visibility AS media_vis, f.is_visible, f.sort_order,
                ti.name AS name_id, ti.description AS desc_id,
                te.name AS name_en, te.description AS desc_en
         FROM school_facilities f
         LEFT JOIN media_assets m ON m.id = f.media_id AND m.deleted_at IS NULL
         LEFT JOIN school_facility_translations ti ON ti.facility_id = f.id AND ti.locale = 'id'
         LEFT JOIN school_facility_translations te ON te.facility_id = f.id AND te.locale = 'en'
         WHERE f.deleted_at IS NULL
         ORDER BY f.sort_order ASC, f.created_at DESC`
      );
      const items: FacilityItem[] = rows.rows.map((r) => ({
        id: r.id,
        slug: r.slug,
        mediaId: r.media_id,
        imageUrl: r.media_id && r.media_vis === 'PUBLIC' ? getPublicMediaUrl(r.media_id, 'PUBLIC') : null,
        isVisible: r.is_visible,
        sortOrder: r.sort_order,
        nameId: r.name_id || '',
        descriptionId: r.desc_id || '',
        nameEn: r.name_en || '',
        descriptionEn: r.desc_en || '',
      }));
      res.json({ items });
    } catch (error) {
      console.error('[ZENPRO SCHOOL] Facilities list error:', error);
      res.status(500).json({ error: { code: 'FACILITIES_ERROR', message: 'Failed to load facilities.' } });
    }
  });

  router.post('/facilities', requirePermission(db, 'school_profile.manage'), async (req: AuthenticatedRequest, res) => {
    const parsed = facilitySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid facility data.' },
      });
      return;
    }

    try {
      const id = crypto.randomUUID();
      const slug = slugify(parsed.data.slug || parsed.data.nameId) || id.slice(0, 8);
      await db.transaction(async (tx) => {
        await tx.query(
          `INSERT INTO school_facilities (id, slug, media_id, is_visible, sort_order)
           VALUES ($1, $2, $3, $4, $5)`,
          [id, slug, parsed.data.mediaId ?? null, parsed.data.isVisible, parsed.data.sortOrder]
        );
        await tx.query(
          `INSERT INTO school_facility_translations (id, facility_id, locale, name, description)
           VALUES ($1, $2, 'id', $3, $4)`,
          [crypto.randomUUID(), id, parsed.data.nameId, parsed.data.descriptionId]
        );
        await tx.query(
          `INSERT INTO school_facility_translations (id, facility_id, locale, name, description)
           VALUES ($1, $2, 'en', $3, $4)`,
          [crypto.randomUUID(), id, parsed.data.nameEn, parsed.data.descriptionEn]
        );
        await writeAuditLog(tx, {
          actorUserId: req.auth!.user.id,
          actorEmail: req.auth!.user.email,
          action: 'school.facility.create',
          entityType: 'school_facility',
          entityId: id,
          status: 'SUCCESS',
          ...extractRequestMeta(req),
          metadata: { slug, nameId: parsed.data.nameId },
        });
      });

      res.status(201).json({ id, slug });
    } catch (error: unknown) {
      if ((error as { code?: string })?.code === '23505') {
        res.status(409).json({ error: { code: 'SLUG_EXISTS', message: 'Facility slug already exists.' } });
        return;
      }
      console.error('[ZENPRO SCHOOL] Create facility error:', error);
      res.status(500).json({ error: { code: 'FACILITY_CREATE_ERROR', message: 'Failed to create facility.' } });
    }
  });

  router.patch('/facilities/:id', requirePermission(db, 'school_profile.manage'), async (req: AuthenticatedRequest, res) => {
    const parsed = facilitySchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid facility update.' },
      });
      return;
    }

    try {
      const id = String(req.params.id);
      const found = await db.query<{ id: string }>(
        'SELECT id FROM school_facilities WHERE id = $1 AND deleted_at IS NULL',
        [id]
      );
      if (found.rows.length === 0) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Facility not found.' } });
        return;
      }

      await db.transaction(async (tx) => {
        if (
          parsed.data.mediaId !== undefined ||
          parsed.data.isVisible !== undefined ||
          parsed.data.sortOrder !== undefined
        ) {
          await tx.query(
            `UPDATE school_facilities
             SET media_id = COALESCE($1, media_id),
                 is_visible = COALESCE($2, is_visible),
                 sort_order = COALESCE($3, sort_order),
                 updated_at = NOW()
             WHERE id = $4`,
            [
              parsed.data.mediaId === undefined ? null : parsed.data.mediaId,
              parsed.data.isVisible ?? null,
              parsed.data.sortOrder ?? null,
              id,
            ]
          );
          if (parsed.data.mediaId === null) {
            await tx.query('UPDATE school_facilities SET media_id = NULL WHERE id = $1', [id]);
          }
        }
        if (parsed.data.nameId !== undefined && parsed.data.descriptionId !== undefined) {
          await tx.query(
            `INSERT INTO school_facility_translations (id, facility_id, locale, name, description)
             VALUES ($1, $2, 'id', $3, $4)
             ON CONFLICT (facility_id, locale) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description`,
            [crypto.randomUUID(), id, parsed.data.nameId, parsed.data.descriptionId]
          );
        }
        if (parsed.data.nameEn !== undefined && parsed.data.descriptionEn !== undefined) {
          await tx.query(
            `INSERT INTO school_facility_translations (id, facility_id, locale, name, description)
             VALUES ($1, $2, 'en', $3, $4)
             ON CONFLICT (facility_id, locale) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description`,
            [crypto.randomUUID(), id, parsed.data.nameEn, parsed.data.descriptionEn]
          );
        }
        await writeAuditLog(tx, {
          actorUserId: req.auth!.user.id,
          actorEmail: req.auth!.user.email,
          action: 'school.facility.update',
          entityType: 'school_facility',
          entityId: id,
          status: 'SUCCESS',
          ...extractRequestMeta(req),
        });
      });

      res.json({ ok: true });
    } catch (error) {
      console.error('[ZENPRO SCHOOL] Update facility error:', error);
      res.status(500).json({ error: { code: 'FACILITY_UPDATE_ERROR', message: 'Failed to update facility.' } });
    }
  });

  router.delete('/facilities/:id', requirePermission(db, 'school_profile.manage'), async (req: AuthenticatedRequest, res) => {
    try {
      const id = String(req.params.id);
      const upd = await db.query(
        'UPDATE school_facilities SET deleted_at = NOW(), updated_at = NOW() WHERE id = $1 AND deleted_at IS NULL',
        [id]
      );
      if (upd.rowCount === 0) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Facility not found.' } });
        return;
      }
      await writeAuditLog(db, {
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        action: 'school.facility.delete',
        entityType: 'school_facility',
        entityId: id,
        status: 'SUCCESS',
        ...extractRequestMeta(req),
      });
      res.json({ ok: true });
    } catch (error) {
      console.error('[ZENPRO SCHOOL] Delete facility error:', error);
      res.status(500).json({ error: { code: 'FACILITY_DELETE_ERROR', message: 'Failed to delete facility.' } });
    }
  });

  // ---------- ACHIEVEMENTS ----------
  router.get('/achievements', requirePermission(db, 'dashboard.view'), async (_req, res) => {
    try {
      const rows = await db.query<{
        id: string;
        achieved_date: Date | string | null;
        level: string;
        media_id: string | null;
        media_vis: string | null;
        is_visible: boolean;
        title_id: string | null;
        desc_id: string | null;
        title_en: string | null;
        desc_en: string | null;
      }>(
        `SELECT a.id, a.achieved_date, a.level, a.media_id, m.visibility AS media_vis, a.is_visible,
                ti.title AS title_id, ti.description AS desc_id,
                te.title AS title_en, te.description AS desc_en
         FROM school_achievements a
         LEFT JOIN media_assets m ON m.id = a.media_id AND m.deleted_at IS NULL
         LEFT JOIN school_achievement_translations ti ON ti.achievement_id = a.id AND ti.locale = 'id'
         LEFT JOIN school_achievement_translations te ON te.achievement_id = a.id AND te.locale = 'en'
         WHERE a.deleted_at IS NULL
         ORDER BY a.achieved_date DESC NULLS LAST, a.created_at DESC`
      );
      const items: AchievementItem[] = rows.rows.map((r) => ({
        id: r.id,
        achievedDate: r.achieved_date ? new Date(r.achieved_date).toISOString().slice(0, 10) : null,
        level: r.level,
        mediaId: r.media_id,
        imageUrl: r.media_id && r.media_vis === 'PUBLIC' ? getPublicMediaUrl(r.media_id, 'PUBLIC') : null,
        isVisible: r.is_visible,
        titleId: r.title_id || '',
        descriptionId: r.desc_id || '',
        titleEn: r.title_en || '',
        descriptionEn: r.desc_en || '',
      }));
      res.json({ items });
    } catch (error) {
      console.error('[ZENPRO SCHOOL] Achievements error:', error);
      res.status(500).json({ error: { code: 'ACHIEVEMENTS_ERROR', message: 'Failed to load achievements.' } });
    }
  });

  router.post('/achievements', requirePermission(db, 'school_profile.manage'), async (req: AuthenticatedRequest, res) => {
    const parsed = achievementSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid achievement data.' },
      });
      return;
    }

    try {
      const id = crypto.randomUUID();
      await db.transaction(async (tx) => {
        await tx.query(
          `INSERT INTO school_achievements (id, achieved_date, level, media_id, is_visible)
           VALUES ($1, $2, $3, $4, $5)`,
          [id, parsed.data.achievedDate ?? null, parsed.data.level, parsed.data.mediaId ?? null, parsed.data.isVisible]
        );
        await tx.query(
          `INSERT INTO school_achievement_translations (id, achievement_id, locale, title, description)
           VALUES ($1, $2, 'id', $3, $4)`,
          [crypto.randomUUID(), id, parsed.data.titleId, parsed.data.descriptionId]
        );
        await tx.query(
          `INSERT INTO school_achievement_translations (id, achievement_id, locale, title, description)
           VALUES ($1, $2, 'en', $3, $4)`,
          [crypto.randomUUID(), id, parsed.data.titleEn, parsed.data.descriptionEn]
        );
        await writeAuditLog(tx, {
          actorUserId: req.auth!.user.id,
          actorEmail: req.auth!.user.email,
          action: 'school.achievement.create',
          entityType: 'school_achievement',
          entityId: id,
          status: 'SUCCESS',
          ...extractRequestMeta(req),
          metadata: { level: parsed.data.level, titleId: parsed.data.titleId },
        });
      });
      res.status(201).json({ id });
    } catch (error) {
      console.error('[ZENPRO SCHOOL] Create achievement error:', error);
      res.status(500).json({ error: { code: 'ACHIEVEMENT_CREATE_ERROR', message: 'Failed to create achievement.' } });
    }
  });

  router.patch('/achievements/:id', requirePermission(db, 'school_profile.manage'), async (req: AuthenticatedRequest, res) => {
    const parsed = achievementSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid achievement update.' },
      });
      return;
    }

    try {
      const id = String(req.params.id);
      const found = await db.query<{ id: string }>(
        'SELECT id FROM school_achievements WHERE id = $1 AND deleted_at IS NULL',
        [id]
      );
      if (found.rows.length === 0) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Achievement not found.' } });
        return;
      }

      await db.transaction(async (tx) => {
        await tx.query(
          `UPDATE school_achievements
           SET achieved_date = COALESCE($1, achieved_date),
               level = COALESCE($2, level),
               is_visible = COALESCE($3, is_visible),
               updated_at = NOW()
           WHERE id = $4`,
          [parsed.data.achievedDate ?? null, parsed.data.level ?? null, parsed.data.isVisible ?? null, id]
        );
        if (parsed.data.mediaId !== undefined) {
          await tx.query('UPDATE school_achievements SET media_id = $1 WHERE id = $2', [parsed.data.mediaId, id]);
        }
        if (parsed.data.titleId !== undefined && parsed.data.descriptionId !== undefined) {
          await tx.query(
            `INSERT INTO school_achievement_translations (id, achievement_id, locale, title, description)
             VALUES ($1, $2, 'id', $3, $4)
             ON CONFLICT (achievement_id, locale) DO UPDATE SET title = EXCLUDED.title, description = EXCLUDED.description`,
            [crypto.randomUUID(), id, parsed.data.titleId, parsed.data.descriptionId]
          );
        }
        if (parsed.data.titleEn !== undefined && parsed.data.descriptionEn !== undefined) {
          await tx.query(
            `INSERT INTO school_achievement_translations (id, achievement_id, locale, title, description)
             VALUES ($1, $2, 'en', $3, $4)
             ON CONFLICT (achievement_id, locale) DO UPDATE SET title = EXCLUDED.title, description = EXCLUDED.description`,
            [crypto.randomUUID(), id, parsed.data.titleEn, parsed.data.descriptionEn]
          );
        }
        await writeAuditLog(tx, {
          actorUserId: req.auth!.user.id,
          actorEmail: req.auth!.user.email,
          action: 'school.achievement.update',
          entityType: 'school_achievement',
          entityId: id,
          status: 'SUCCESS',
          ...extractRequestMeta(req),
        });
      });

      res.json({ ok: true });
    } catch (error) {
      console.error('[ZENPRO SCHOOL] Update achievement error:', error);
      res.status(500).json({ error: { code: 'ACHIEVEMENT_UPDATE_ERROR', message: 'Failed to update achievement.' } });
    }
  });

  router.delete('/achievements/:id', requirePermission(db, 'school_profile.manage'), async (req: AuthenticatedRequest, res) => {
    try {
      const id = String(req.params.id);
      const upd = await db.query(
        'UPDATE school_achievements SET deleted_at = NOW(), updated_at = NOW() WHERE id = $1 AND deleted_at IS NULL',
        [id]
      );
      if (upd.rowCount === 0) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Achievement not found.' } });
        return;
      }
      await writeAuditLog(db, {
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        action: 'school.achievement.delete',
        entityType: 'school_achievement',
        entityId: id,
        status: 'SUCCESS',
        ...extractRequestMeta(req),
      });
      res.json({ ok: true });
    } catch (error) {
      console.error('[ZENPRO SCHOOL] Delete achievement error:', error);
      res.status(500).json({ error: { code: 'ACHIEVEMENT_DELETE_ERROR', message: 'Failed to delete achievement.' } });
    }
  });

  // ---------- STAFF (GTK) ----------
  router.get('/staff-positions', requirePermission(db, 'dashboard.view'), async (_req, res) => {
    try {
      const rows = await db.query<{ id: string; code: string; name_id: string; name_en: string }>(
        'SELECT id, code, name_id, name_en FROM staff_positions ORDER BY sort_order ASC'
      );
      const items: StaffPositionItem[] = rows.rows.map((r) => ({
        id: r.id,
        code: r.code,
        nameId: r.name_id,
        nameEn: r.name_en,
      }));
      res.json({ items });
    } catch (error) {
      console.error('[ZENPRO SCHOOL] Staff positions error:', error);
      res.status(500).json({ error: { code: 'POSITIONS_ERROR', message: 'Failed to load staff positions.' } });
    }
  });

  router.get('/staff', requirePermission(db, 'dashboard.view'), async (_req, res) => {
    try {
      const rows = await db.query<{
        id: string;
        staff_type: string;
        full_name: string;
        position_id: string | null;
        pos_name_id: string | null;
        pos_name_en: string | null;
        department: string | null;
        photo_media_id: string | null;
        media_vis: string | null;
        bio_id: string | null;
        bio_en: string | null;
        is_visible: boolean;
        sort_order: number;
      }>(
        `SELECT s.id, s.staff_type, s.full_name, s.position_id,
                p.name_id AS pos_name_id, p.name_en AS pos_name_en,
                s.department, s.photo_media_id, m.visibility AS media_vis,
                s.bio_id, s.bio_en, s.is_visible, s.sort_order
         FROM staff_profiles s
         LEFT JOIN staff_positions p ON p.id = s.position_id
         LEFT JOIN media_assets m ON m.id = s.photo_media_id AND m.deleted_at IS NULL
         WHERE s.deleted_at IS NULL
         ORDER BY s.sort_order ASC, s.full_name ASC`
      );
      const items: StaffProfileItem[] = rows.rows.map((r) => ({
        id: r.id,
        staffType: r.staff_type === 'STAFF' ? 'STAFF' : 'TEACHER',
        fullName: r.full_name,
        positionId: r.position_id,
        positionNameId: r.pos_name_id,
        positionNameEn: r.pos_name_en,
        department: r.department,
        photoMediaId: r.photo_media_id,
        photoUrl:
          r.photo_media_id && r.media_vis === 'PUBLIC' ? getPublicMediaUrl(r.photo_media_id, 'PUBLIC') : null,
        bioId: r.bio_id,
        bioEn: r.bio_en,
        isVisible: r.is_visible,
        sortOrder: r.sort_order,
      }));
      res.json({ items });
    } catch (error) {
      console.error('[ZENPRO SCHOOL] Staff list error:', error);
      res.status(500).json({ error: { code: 'STAFF_LIST_ERROR', message: 'Failed to load GTK profiles.' } });
    }
  });

  router.post('/staff', requirePermission(db, 'school_profile.manage'), async (req: AuthenticatedRequest, res) => {
    const parsed = staffSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid GTK data.' },
      });
      return;
    }

    try {
      const id = crypto.randomUUID();
      await db.transaction(async (tx) => {
        await tx.query(
          `INSERT INTO staff_profiles (
            id, staff_type, full_name, position_id, department,
            photo_media_id, bio_id, bio_en, is_visible, sort_order
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
          [
            id,
            parsed.data.staffType,
            parsed.data.fullName,
            parsed.data.positionId ?? null,
            parsed.data.department ?? null,
            parsed.data.photoMediaId ?? null,
            parsed.data.bioId ?? null,
            parsed.data.bioEn ?? null,
            parsed.data.isVisible,
            parsed.data.sortOrder,
          ]
        );
        await writeAuditLog(tx, {
          actorUserId: req.auth!.user.id,
          actorEmail: req.auth!.user.email,
          action: 'school.staff.create',
          entityType: 'staff_profile',
          entityId: id,
          status: 'SUCCESS',
          ...extractRequestMeta(req),
          metadata: { staffType: parsed.data.staffType, fullName: parsed.data.fullName },
        });
      });

      res.status(201).json({ id });
    } catch (error) {
      console.error('[ZENPRO SCHOOL] Create staff error:', error);
      res.status(500).json({ error: { code: 'STAFF_CREATE_ERROR', message: 'Failed to create GTK profile.' } });
    }
  });

  router.patch('/staff/:id', requirePermission(db, 'school_profile.manage'), async (req: AuthenticatedRequest, res) => {
    const parsed = staffSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid GTK update.' },
      });
      return;
    }

    try {
      const id = String(req.params.id);
      const existing = await db.query<{
        staff_type: string;
        full_name: string;
        position_id: string | null;
        department: string | null;
        photo_media_id: string | null;
        bio_id: string | null;
        bio_en: string | null;
        is_visible: boolean;
        sort_order: number;
      }>(
        `SELECT staff_type, full_name, position_id, department, photo_media_id, bio_id, bio_en, is_visible, sort_order
         FROM staff_profiles WHERE id = $1 AND deleted_at IS NULL`,
        [id]
      );
      if (existing.rows.length === 0) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'GTK profile not found.' } });
        return;
      }
      const cur = existing.rows[0];

      await db.transaction(async (tx) => {
        await tx.query(
          `UPDATE staff_profiles
           SET staff_type = $1, full_name = $2, position_id = $3, department = $4,
               photo_media_id = $5, bio_id = $6, bio_en = $7, is_visible = $8,
               sort_order = $9, updated_at = NOW()
           WHERE id = $10`,
          [
            parsed.data.staffType ?? cur.staff_type,
            parsed.data.fullName ?? cur.full_name,
            parsed.data.positionId !== undefined ? parsed.data.positionId : cur.position_id,
            parsed.data.department !== undefined ? parsed.data.department : cur.department,
            parsed.data.photoMediaId !== undefined ? parsed.data.photoMediaId : cur.photo_media_id,
            parsed.data.bioId !== undefined ? parsed.data.bioId : cur.bio_id,
            parsed.data.bioEn !== undefined ? parsed.data.bioEn : cur.bio_en,
            parsed.data.isVisible ?? cur.is_visible,
            parsed.data.sortOrder ?? cur.sort_order,
            id,
          ]
        );
        await writeAuditLog(tx, {
          actorUserId: req.auth!.user.id,
          actorEmail: req.auth!.user.email,
          action: 'school.staff.update',
          entityType: 'staff_profile',
          entityId: id,
          status: 'SUCCESS',
          ...extractRequestMeta(req),
        });
      });

      res.json({ ok: true });
    } catch (error) {
      console.error('[ZENPRO SCHOOL] Update staff error:', error);
      res.status(500).json({ error: { code: 'STAFF_UPDATE_ERROR', message: 'Failed to update GTK profile.' } });
    }
  });

  router.delete('/staff/:id', requirePermission(db, 'school_profile.manage'), async (req: AuthenticatedRequest, res) => {
    try {
      const id = String(req.params.id);
      const upd = await db.query(
        'UPDATE staff_profiles SET deleted_at = NOW(), updated_at = NOW() WHERE id = $1 AND deleted_at IS NULL',
        [id]
      );
      if (upd.rowCount === 0) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'GTK profile not found.' } });
        return;
      }
      await writeAuditLog(db, {
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        action: 'school.staff.delete',
        entityType: 'staff_profile',
        entityId: id,
        status: 'SUCCESS',
        ...extractRequestMeta(req),
      });
      res.json({ ok: true });
    } catch (error) {
      console.error('[ZENPRO SCHOOL] Delete staff error:', error);
      res.status(500).json({ error: { code: 'STAFF_DELETE_ERROR', message: 'Failed to delete GTK profile.' } });
    }
  });

  // ---------- STUDY PROGRAMS ----------
  router.get('/study-programs', requirePermission(db, 'dashboard.view'), async (_req, res) => {
    try {
      const rows = await db.query<{
        id: string;
        code: string;
        slug: string;
        cover_media_id: string | null;
        media_vis: string | null;
        is_active: boolean;
        sort_order: number;
        name_id: string | null;
        summary_id: string | null;
        desc_id: string | null;
        name_en: string | null;
        summary_en: string | null;
        desc_en: string | null;
      }>(
        `SELECT sp.id, sp.code, sp.slug, sp.cover_media_id, m.visibility AS media_vis, sp.is_active, sp.sort_order,
                ti.name AS name_id, ti.summary AS summary_id, ti.description AS desc_id,
                te.name AS name_en, te.summary AS summary_en, te.description AS desc_en
         FROM study_programs sp
         LEFT JOIN media_assets m ON m.id = sp.cover_media_id AND m.deleted_at IS NULL
         LEFT JOIN study_program_translations ti ON ti.study_program_id = sp.id AND ti.locale = 'id'
         LEFT JOIN study_program_translations te ON te.study_program_id = sp.id AND te.locale = 'en'
         WHERE sp.deleted_at IS NULL
         ORDER BY sp.sort_order ASC, sp.code ASC`
      );

      const items: StudyProgramItem[] = rows.rows.map((r) => ({
        id: r.id,
        code: r.code,
        slug: r.slug,
        coverMediaId: r.cover_media_id,
        coverImageUrl:
          r.cover_media_id && r.media_vis === 'PUBLIC' ? getPublicMediaUrl(r.cover_media_id, 'PUBLIC') : null,
        isActive: r.is_active,
        sortOrder: r.sort_order,
        nameId: r.name_id || '',
        summaryId: r.summary_id || '',
        descriptionId: r.desc_id || '',
        nameEn: r.name_en || '',
        summaryEn: r.summary_en || '',
        descriptionEn: r.desc_en || '',
      }));
      res.json({ items });
    } catch (error) {
      console.error('[ZENPRO SCHOOL] Study programs list error:', error);
      res.status(500).json({ error: { code: 'PROGRAMS_ERROR', message: 'Failed to load study programs.' } });
    }
  });

  router.post('/study-programs', requirePermission(db, 'school_profile.manage'), async (req: AuthenticatedRequest, res) => {
    const parsed = studyProgramSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid study program data.' },
      });
      return;
    }

    try {
      const id = crypto.randomUUID();
      const code = parsed.data.code.toUpperCase();
      const slug = slugify(parsed.data.slug || parsed.data.nameId) || slugify(code);

      await db.transaction(async (tx) => {
        await tx.query(
          `INSERT INTO study_programs (id, code, slug, cover_media_id, is_active, sort_order)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [id, code, slug, parsed.data.coverMediaId ?? null, parsed.data.isActive, parsed.data.sortOrder]
        );
        await tx.query(
          `INSERT INTO study_program_translations (id, study_program_id, locale, name, summary, description)
           VALUES ($1, $2, 'id', $3, $4, $5)`,
          [crypto.randomUUID(), id, parsed.data.nameId, parsed.data.summaryId, parsed.data.descriptionId]
        );
        await tx.query(
          `INSERT INTO study_program_translations (id, study_program_id, locale, name, summary, description)
           VALUES ($1, $2, 'en', $3, $4, $5)`,
          [crypto.randomUUID(), id, parsed.data.nameEn, parsed.data.summaryEn, parsed.data.descriptionEn]
        );
        await writeAuditLog(tx, {
          actorUserId: req.auth!.user.id,
          actorEmail: req.auth!.user.email,
          action: 'school.study_program.create',
          entityType: 'study_program',
          entityId: id,
          status: 'SUCCESS',
          ...extractRequestMeta(req),
          metadata: { code, slug },
        });
      });

      res.status(201).json({ id, code, slug });
    } catch (error: unknown) {
      if ((error as { code?: string })?.code === '23505') {
        res.status(409).json({
          error: { code: 'DUPLICATE_PROGRAM', message: 'Study program code or slug already exists.' },
        });
        return;
      }
      console.error('[ZENPRO SCHOOL] Create program error:', error);
      res.status(500).json({ error: { code: 'PROGRAM_CREATE_ERROR', message: 'Failed to create study program.' } });
    }
  });

  router.patch('/study-programs/:id', requirePermission(db, 'school_profile.manage'), async (req: AuthenticatedRequest, res) => {
    const parsed = studyProgramSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid study program update.' },
      });
      return;
    }

    try {
      const id = String(req.params.id);
      const existing = await db.query<{
        code: string;
        slug: string;
        cover_media_id: string | null;
        is_active: boolean;
        sort_order: number;
      }>(
        'SELECT code, slug, cover_media_id, is_active, sort_order FROM study_programs WHERE id = $1 AND deleted_at IS NULL',
        [id]
      );
      if (existing.rows.length === 0) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Study program not found.' } });
        return;
      }
      const cur = existing.rows[0];

      await db.transaction(async (tx) => {
        await tx.query(
          `UPDATE study_programs
           SET code = $1, slug = $2, cover_media_id = $3, is_active = $4, sort_order = $5, updated_at = NOW()
           WHERE id = $6`,
          [
            parsed.data.code ? parsed.data.code.toUpperCase() : cur.code,
            parsed.data.slug ? slugify(parsed.data.slug) : cur.slug,
            parsed.data.coverMediaId !== undefined ? parsed.data.coverMediaId : cur.cover_media_id,
            parsed.data.isActive ?? cur.is_active,
            parsed.data.sortOrder ?? cur.sort_order,
            id,
          ]
        );
        if (parsed.data.nameId !== undefined && parsed.data.summaryId !== undefined && parsed.data.descriptionId !== undefined) {
          await tx.query(
            `INSERT INTO study_program_translations (id, study_program_id, locale, name, summary, description)
             VALUES ($1, $2, 'id', $3, $4, $5)
             ON CONFLICT (study_program_id, locale) DO UPDATE
               SET name = EXCLUDED.name, summary = EXCLUDED.summary, description = EXCLUDED.description`,
            [crypto.randomUUID(), id, parsed.data.nameId, parsed.data.summaryId, parsed.data.descriptionId]
          );
        }
        if (parsed.data.nameEn !== undefined && parsed.data.summaryEn !== undefined && parsed.data.descriptionEn !== undefined) {
          await tx.query(
            `INSERT INTO study_program_translations (id, study_program_id, locale, name, summary, description)
             VALUES ($1, $2, 'en', $3, $4, $5)
             ON CONFLICT (study_program_id, locale) DO UPDATE
               SET name = EXCLUDED.name, summary = EXCLUDED.summary, description = EXCLUDED.description`,
            [crypto.randomUUID(), id, parsed.data.nameEn, parsed.data.summaryEn, parsed.data.descriptionEn]
          );
        }
        await writeAuditLog(tx, {
          actorUserId: req.auth!.user.id,
          actorEmail: req.auth!.user.email,
          action: 'school.study_program.update',
          entityType: 'study_program',
          entityId: id,
          status: 'SUCCESS',
          ...extractRequestMeta(req),
        });
      });

      res.json({ ok: true });
    } catch (error: unknown) {
      if ((error as { code?: string })?.code === '23505') {
        res.status(409).json({
          error: { code: 'DUPLICATE_PROGRAM', message: 'Study program code or slug already exists.' },
        });
        return;
      }
      console.error('[ZENPRO SCHOOL] Update program error:', error);
      res.status(500).json({ error: { code: 'PROGRAM_UPDATE_ERROR', message: 'Failed to update study program.' } });
    }
  });

  router.delete('/study-programs/:id', requirePermission(db, 'school_profile.manage'), async (req: AuthenticatedRequest, res) => {
    try {
      const id = String(req.params.id);
      const upd = await db.query(
        'UPDATE study_programs SET deleted_at = NOW(), updated_at = NOW() WHERE id = $1 AND deleted_at IS NULL',
        [id]
      );
      if (upd.rowCount === 0) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Study program not found.' } });
        return;
      }
      await writeAuditLog(db, {
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        action: 'school.study_program.delete',
        entityType: 'study_program',
        entityId: id,
        status: 'SUCCESS',
        ...extractRequestMeta(req),
      });
      res.json({ ok: true });
    } catch (error) {
      console.error('[ZENPRO SCHOOL] Delete program error:', error);
      res.status(500).json({ error: { code: 'PROGRAM_DELETE_ERROR', message: 'Failed to delete study program.' } });
    }
  });

  return router;
}
