import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import {
  HERO_FOCAL_POINTS,
  normalizeHeroFocalPoint,
  type ExternalAppIconKey,
  type ExternalAppItem,
  type ExternalAppPlacement,
  type HeroSlideItem,
} from '../../shared/phase101Types';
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

const HEX_COLOR_RX = /^#[0-9A-Fa-f]{6}$/;

const EXTERNAL_APP_PLACEMENTS = ['HEADER', 'DROPDOWN', 'HOMEPAGE', 'SECTION', 'FOOTER'] as const;
const EXTERNAL_APP_ICONS = [
  'globe',
  'graduation-cap',
  'book-open',
  'clipboard-check',
  'file-spreadsheet',
  'laptop',
  'library',
  'shield-check',
  'calendar',
  'mail',
  'users',
  'award',
] as const;

export function isStrictHttpsUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!/^https:\/\//i.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    if (!parsed.hostname || parsed.username || parsed.password) return false;
    return true;
  } catch {
    return false;
  }
}

export function isSafeHeroCtaUrl(raw: string | null | undefined): boolean {
  if (!raw || raw.trim() === '') return true;
  const trimmed = raw.trim();
  if (trimmed.startsWith('/')) {
    return !trimmed.startsWith('//') && !/[<>"'\s]/.test(trimmed);
  }
  return isStrictHttpsUrl(trimmed);
}

const heroSlideCreateSchema = z.object({
  mediaId: z.string().uuid().nullable().optional(),
  titleId: z.string().trim().min(2, 'Judul Bahasa Indonesia wajib diisi.').max(200),
  titleEn: z.string().trim().max(200).optional().default(''),
  descriptionId: z.string().trim().max(600).optional().default(''),
  descriptionEn: z.string().trim().max(600).optional().default(''),
  ctaLabelId: z.string().trim().max(120).nullable().optional(),
  ctaLabelEn: z.string().trim().max(120).nullable().optional(),
  ctaUrl: z
    .string()
    .trim()
    .max(512)
    .nullable()
    .optional()
    .refine((v) => isSafeHeroCtaUrl(v), {
      message: 'URL tombol CTA harus berupa rute internal (/...) atau URL HTTPS yang valid.',
    }),
  focalPoint: z.enum(HERO_FOCAL_POINTS).optional().default('center'),
  sortOrder: z.number().int().min(0).max(999).optional().default(0),
  isActive: z.boolean().optional().default(true),
});

const heroSlideUpdateSchema = heroSlideCreateSchema.partial();

const reorderSchema = z.object({
  orderedIds: z.array(z.string().uuid()).min(1),
});

const externalAppCreateSchema = z.object({
  nameId: z.string().trim().min(2, 'Nama aplikasi (ID) minimal 2 karakter.').max(120),
  nameEn: z.string().trim().max(120).optional().default(''),
  descriptionId: z.string().trim().max(400).optional().default(''),
  descriptionEn: z.string().trim().max(400).optional().default(''),
  appUrl: z
    .string()
    .trim()
    .min(10)
    .max(512)
    .refine((v) => isStrictHttpsUrl(v), {
      message: 'URL aplikasi eksternal wajib menggunakan protokol HTTPS (https://...) tanpa kredensial tertanam.',
    }),
  iconKey: z.enum(EXTERNAL_APP_ICONS).optional().default('globe'),
  buttonColor: z
    .string()
    .trim()
    .regex(HEX_COLOR_RX, 'Warna tombol harus berupa kode hex 6 digit (contoh: #1D4ED8).')
    .optional()
    .default('#1D4ED8'),
  placement: z.enum(EXTERNAL_APP_PLACEMENTS).optional().default('HOMEPAGE'),
  sortOrder: z.number().int().min(0).max(999).optional().default(0),
  isActive: z.boolean().optional().default(true),
  openInNewTab: z.boolean().optional().default(true),
});

const externalAppUpdateSchema = externalAppCreateSchema.partial();

interface HeroSlideRow {
  id: string;
  media_id: string | null;
  media_vis: string | null;
  title_id: string;
  title_en: string;
  description_id: string;
  description_en: string;
  cta_label_id: string | null;
  cta_label_en: string | null;
  cta_url: string | null;
  focal_point?: string | null;
  sort_order: number;
  is_active: boolean;
  created_at: Date | string;
  updated_at: Date | string;
}

function mapHeroRow(r: HeroSlideRow): HeroSlideItem {
  return {
    id: r.id,
    mediaId: r.media_id,
    imageUrl: r.media_id && r.media_vis === 'PUBLIC' ? getPublicMediaUrl(r.media_id, 'PUBLIC') : null,
    titleId: r.title_id,
    titleEn: r.title_en,
    descriptionId: r.description_id,
    descriptionEn: r.description_en,
    ctaLabelId: r.cta_label_id,
    ctaLabelEn: r.cta_label_en,
    ctaUrl: r.cta_url,
    focalPoint: normalizeHeroFocalPoint(r.focal_point),
    sortOrder: r.sort_order,
    isActive: r.is_active,
    createdAt: new Date(r.created_at).toISOString(),
    updatedAt: new Date(r.updated_at).toISOString(),
  };
}

interface ExternalAppRow {
  id: string;
  name_id: string;
  name_en: string;
  description_id: string;
  description_en: string;
  app_url: string;
  icon_key: string;
  button_color: string;
  placement: string;
  sort_order: number;
  is_active: boolean;
  open_in_new_tab: boolean;
  created_at: Date | string;
  updated_at: Date | string;
}

function mapExternalAppRow(r: ExternalAppRow): ExternalAppItem {
  return {
    id: r.id,
    nameId: r.name_id,
    nameEn: r.name_en,
    descriptionId: r.description_id,
    descriptionEn: r.description_en,
    appUrl: r.app_url,
    iconKey: r.icon_key as ExternalAppIconKey,
    buttonColor: r.button_color,
    placement: r.placement as ExternalAppPlacement,
    sortOrder: r.sort_order,
    isActive: r.is_active,
    openInNewTab: r.open_in_new_tab,
    createdAt: new Date(r.created_at).toISOString(),
    updatedAt: new Date(r.updated_at).toISOString(),
  };
}

export function createAdminHeroSlidesRouter(db: DbClient): Router {
  const router = Router();
  router.use(requireAuth(db));
  router.use(requireCsrf(db));

  router.get('/', requirePermission(db, 'website.builder.edit'), async (_req, res) => {
    try {
      const rows = await db.query<HeroSlideRow>(
        `SELECT hs.*, m.visibility AS media_vis
         FROM hero_slides hs
         LEFT JOIN media_assets m ON m.id = hs.media_id AND m.deleted_at IS NULL
         ORDER BY hs.sort_order ASC, hs.created_at ASC`
      );
      res.json({ items: rows.rows.map(mapHeroRow) });
    } catch (error) {
      console.error('[ZENPRO HERO] List failed:', error);
      res.status(500).json({ error: { code: 'HERO_LIST_ERROR', message: 'Gagal memuat daftar Hero Carousel.' } });
    }
  });

  router.post('/', requirePermission(db, 'website.builder.edit'), async (req: AuthenticatedRequest, res) => {
    const parsed = heroSlideCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Data slide tidak valid.' },
      });
      return;
    }

    const d = parsed.data;
    try {
      if (d.mediaId) {
        const mediaCheck = await db.query<{ id: string; visibility: string; mime_type: string }>(
          `SELECT id, visibility, mime_type FROM media_assets WHERE id = $1 AND deleted_at IS NULL`,
          [d.mediaId]
        );
        if (
          mediaCheck.rows.length === 0 ||
          mediaCheck.rows[0].visibility !== 'PUBLIC' ||
          !mediaCheck.rows[0].mime_type.startsWith('image/')
        ) {
          res.status(400).json({
            error: { code: 'INVALID_MEDIA', message: 'Gambar slide harus berupa media gambar PUBLIC yang valid.' },
          });
          return;
        }
      }

      const id = crypto.randomUUID();
      await db.query(
        `INSERT INTO hero_slides (
          id, media_id, title_id, title_en, description_id, description_en,
          cta_label_id, cta_label_en, cta_url, focal_point, sort_order, is_active
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
        [
          id,
          d.mediaId ?? null,
          d.titleId,
          d.titleEn,
          d.descriptionId,
          d.descriptionEn,
          d.ctaLabelId || null,
          d.ctaLabelEn || null,
          d.ctaUrl || null,
          d.focalPoint,
          d.sortOrder,
          d.isActive,
        ]
      );

      await writeAuditLog(db, {
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        action: 'hero_slide.create',
        entityType: 'hero_slide',
        entityId: id,
        status: 'SUCCESS',
        ...extractRequestMeta(req),
        metadata: { titleId: d.titleId, isActive: d.isActive },
      });

      const created = await db.query<HeroSlideRow>(
        `SELECT hs.*, m.visibility AS media_vis
         FROM hero_slides hs
         LEFT JOIN media_assets m ON m.id = hs.media_id AND m.deleted_at IS NULL
         WHERE hs.id = $1`,
        [id]
      );
      res.status(201).json({ item: mapHeroRow(created.rows[0]) });
    } catch (error) {
      console.error('[ZENPRO HERO] Create failed:', error);
      res.status(500).json({ error: { code: 'HERO_CREATE_ERROR', message: 'Gagal menambahkan slide Hero Carousel.' } });
    }
  });

  router.patch('/:id', requirePermission(db, 'website.builder.edit'), async (req: AuthenticatedRequest, res) => {
    const id = String(req.params.id || '').trim();
    const parsed = heroSlideUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Perubahan slide tidak valid.' },
      });
      return;
    }

    try {
      const existingRes = await db.query<HeroSlideRow>('SELECT *, NULL AS media_vis FROM hero_slides WHERE id = $1', [id]);
      if (existingRes.rows.length === 0) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Slide tidak ditemukan.' } });
        return;
      }
      const ex = existingRes.rows[0];
      const d = parsed.data;

      if (d.mediaId) {
        const mediaCheck = await db.query<{ id: string; visibility: string; mime_type: string }>(
          `SELECT id, visibility, mime_type FROM media_assets WHERE id = $1 AND deleted_at IS NULL`,
          [d.mediaId]
        );
        if (
          mediaCheck.rows.length === 0 ||
          mediaCheck.rows[0].visibility !== 'PUBLIC' ||
          !mediaCheck.rows[0].mime_type.startsWith('image/')
        ) {
          res.status(400).json({
            error: { code: 'INVALID_MEDIA', message: 'Gambar slide harus berupa media gambar PUBLIC yang valid.' },
          });
          return;
        }
      }

      await db.query(
        `UPDATE hero_slides
         SET media_id = $1,
             title_id = $2,
             title_en = $3,
             description_id = $4,
             description_en = $5,
             cta_label_id = $6,
             cta_label_en = $7,
             cta_url = $8,
             focal_point = $9,
             sort_order = $10,
             is_active = $11,
             updated_at = NOW()
         WHERE id = $12`,
        [
          d.mediaId !== undefined ? d.mediaId : ex.media_id,
          d.titleId ?? ex.title_id,
          d.titleEn ?? ex.title_en,
          d.descriptionId ?? ex.description_id,
          d.descriptionEn ?? ex.description_en,
          d.ctaLabelId !== undefined ? d.ctaLabelId || null : ex.cta_label_id,
          d.ctaLabelEn !== undefined ? d.ctaLabelEn || null : ex.cta_label_en,
          d.ctaUrl !== undefined ? d.ctaUrl || null : ex.cta_url,
          d.focalPoint ?? normalizeHeroFocalPoint(ex.focal_point),
          d.sortOrder ?? ex.sort_order,
          d.isActive ?? ex.is_active,
          id,
        ]
      );

      await writeAuditLog(db, {
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        action: 'hero_slide.update',
        entityType: 'hero_slide',
        entityId: id,
        status: 'SUCCESS',
        ...extractRequestMeta(req),
        metadata: { titleId: d.titleId ?? ex.title_id, isActive: d.isActive ?? ex.is_active },
      });

      const updated = await db.query<HeroSlideRow>(
        `SELECT hs.*, m.visibility AS media_vis
         FROM hero_slides hs
         LEFT JOIN media_assets m ON m.id = hs.media_id AND m.deleted_at IS NULL
         WHERE hs.id = $1`,
        [id]
      );
      res.json({ item: mapHeroRow(updated.rows[0]) });
    } catch (error) {
      console.error('[ZENPRO HERO] Update failed:', error);
      res.status(500).json({ error: { code: 'HERO_UPDATE_ERROR', message: 'Gagal memperbarui slide Hero Carousel.' } });
    }
  });

  router.post('/reorder', requirePermission(db, 'website.builder.edit'), async (req: AuthenticatedRequest, res) => {
    const parsed = reorderSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Daftar urutan slide tidak valid.' } });
      return;
    }

    try {
      await db.transaction(async (tx) => {
        for (let i = 0; i < parsed.data.orderedIds.length; i += 1) {
          await tx.query('UPDATE hero_slides SET sort_order = $1, updated_at = NOW() WHERE id = $2', [
            i + 1,
            parsed.data.orderedIds[i],
          ]);
        }
        await writeAuditLog(tx, {
          actorUserId: req.auth!.user.id,
          actorEmail: req.auth!.user.email,
          action: 'hero_slide.reorder',
          entityType: 'hero_slide',
          status: 'SUCCESS',
          ...extractRequestMeta(req),
          metadata: { count: parsed.data.orderedIds.length },
        });
      });
      res.json({ ok: true });
    } catch (error) {
      console.error('[ZENPRO HERO] Reorder failed:', error);
      res.status(500).json({ error: { code: 'HERO_REORDER_ERROR', message: 'Gagal mengubah urutan slide.' } });
    }
  });

  router.delete('/:id', requirePermission(db, 'website.builder.edit'), async (req: AuthenticatedRequest, res) => {
    const id = String(req.params.id || '').trim();
    try {
      const deleted = await db.query<{ id: string; title_id: string }>(
        'DELETE FROM hero_slides WHERE id = $1 RETURNING id, title_id',
        [id]
      );
      if (deleted.rows.length === 0) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Slide tidak ditemukan.' } });
        return;
      }

      await writeAuditLog(db, {
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        action: 'hero_slide.delete',
        entityType: 'hero_slide',
        entityId: id,
        status: 'SUCCESS',
        ...extractRequestMeta(req),
        metadata: { titleId: deleted.rows[0].title_id },
      });

      res.json({ ok: true });
    } catch (error) {
      console.error('[ZENPRO HERO] Delete failed:', error);
      res.status(500).json({ error: { code: 'HERO_DELETE_ERROR', message: 'Gagal menghapus slide Hero Carousel.' } });
    }
  });

  return router;
}

export function createAdminExternalAppsRouter(db: DbClient): Router {
  const router = Router();
  router.use(requireAuth(db));
  router.use(requireCsrf(db));

  router.get('/', requirePermission(db, 'settings.read'), async (_req, res) => {
    try {
      const rows = await db.query<ExternalAppRow>(
        'SELECT * FROM external_apps ORDER BY sort_order ASC, created_at ASC'
      );
      res.json({ items: rows.rows.map(mapExternalAppRow) });
    } catch (error) {
      console.error('[ZENPRO APPS] List failed:', error);
      res.status(500).json({ error: { code: 'APPS_LIST_ERROR', message: 'Gagal memuat daftar aplikasi eksternal.' } });
    }
  });

  router.post('/', requirePermission(db, 'settings.update'), async (req: AuthenticatedRequest, res) => {
    const parsed = externalAppCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: parsed.error.issues[0]?.message || 'Data aplikasi eksternal tidak valid.',
        },
      });
      return;
    }

    const d = parsed.data;
    try {
      const id = crypto.randomUUID();
      const inserted = await db.query<ExternalAppRow>(
        `INSERT INTO external_apps (
          id, name_id, name_en, description_id, description_en,
          app_url, icon_key, button_color, placement, sort_order, is_active, open_in_new_tab
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
        RETURNING *`,
        [
          id,
          d.nameId,
          d.nameEn,
          d.descriptionId,
          d.descriptionEn,
          d.appUrl,
          d.iconKey,
          d.buttonColor,
          d.placement,
          d.sortOrder,
          d.isActive,
          d.openInNewTab,
        ]
      );

      await writeAuditLog(db, {
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        action: 'external_app.create',
        entityType: 'external_app',
        entityId: id,
        status: 'SUCCESS',
        ...extractRequestMeta(req),
        metadata: { nameId: d.nameId, placement: d.placement, appUrl: d.appUrl },
      });

      res.status(201).json({ item: mapExternalAppRow(inserted.rows[0]) });
    } catch (error) {
      console.error('[ZENPRO APPS] Create failed:', error);
      res.status(500).json({ error: { code: 'APPS_CREATE_ERROR', message: 'Gagal menambahkan aplikasi eksternal.' } });
    }
  });

  router.patch('/:id', requirePermission(db, 'settings.update'), async (req: AuthenticatedRequest, res) => {
    const id = String(req.params.id || '').trim();
    const parsed = externalAppUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: parsed.error.issues[0]?.message || 'Perubahan aplikasi eksternal tidak valid.',
        },
      });
      return;
    }

    try {
      const existingRes = await db.query<ExternalAppRow>('SELECT * FROM external_apps WHERE id = $1', [id]);
      if (existingRes.rows.length === 0) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Aplikasi eksternal tidak ditemukan.' } });
        return;
      }

      const ex = existingRes.rows[0];
      const d = parsed.data;

      const updated = await db.query<ExternalAppRow>(
        `UPDATE external_apps
         SET name_id = $1,
             name_en = $2,
             description_id = $3,
             description_en = $4,
             app_url = $5,
             icon_key = $6,
             button_color = $7,
             placement = $8,
             sort_order = $9,
             is_active = $10,
             open_in_new_tab = $11,
             updated_at = NOW()
         WHERE id = $12
         RETURNING *`,
        [
          d.nameId ?? ex.name_id,
          d.nameEn ?? ex.name_en,
          d.descriptionId ?? ex.description_id,
          d.descriptionEn ?? ex.description_en,
          d.appUrl ?? ex.app_url,
          d.iconKey ?? ex.icon_key,
          d.buttonColor ?? ex.button_color,
          d.placement ?? ex.placement,
          d.sortOrder ?? ex.sort_order,
          d.isActive ?? ex.is_active,
          d.openInNewTab ?? ex.open_in_new_tab,
          id,
        ]
      );

      await writeAuditLog(db, {
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        action: 'external_app.update',
        entityType: 'external_app',
        entityId: id,
        status: 'SUCCESS',
        ...extractRequestMeta(req),
        metadata: { nameId: updated.rows[0].name_id, placement: updated.rows[0].placement, isActive: updated.rows[0].is_active },
      });

      res.json({ item: mapExternalAppRow(updated.rows[0]) });
    } catch (error) {
      console.error('[ZENPRO APPS] Update failed:', error);
      res.status(500).json({ error: { code: 'APPS_UPDATE_ERROR', message: 'Gagal memperbarui aplikasi eksternal.' } });
    }
  });

  router.post('/reorder', requirePermission(db, 'settings.update'), async (req: AuthenticatedRequest, res) => {
    const parsed = reorderSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Daftar urutan aplikasi tidak valid.' } });
      return;
    }

    try {
      await db.transaction(async (tx) => {
        for (let i = 0; i < parsed.data.orderedIds.length; i += 1) {
          await tx.query('UPDATE external_apps SET sort_order = $1, updated_at = NOW() WHERE id = $2', [
            i + 1,
            parsed.data.orderedIds[i],
          ]);
        }
        await writeAuditLog(tx, {
          actorUserId: req.auth!.user.id,
          actorEmail: req.auth!.user.email,
          action: 'external_app.reorder',
          entityType: 'external_app',
          status: 'SUCCESS',
          ...extractRequestMeta(req),
          metadata: { count: parsed.data.orderedIds.length },
        });
      });
      res.json({ ok: true });
    } catch (error) {
      console.error('[ZENPRO APPS] Reorder failed:', error);
      res.status(500).json({ error: { code: 'APPS_REORDER_ERROR', message: 'Gagal mengubah urutan aplikasi.' } });
    }
  });

  router.delete('/:id', requirePermission(db, 'settings.update'), async (req: AuthenticatedRequest, res) => {
    const id = String(req.params.id || '').trim();
    try {
      const deleted = await db.query<{ id: string; name_id: string }>(
        'DELETE FROM external_apps WHERE id = $1 RETURNING id, name_id',
        [id]
      );
      if (deleted.rows.length === 0) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Aplikasi eksternal tidak ditemukan.' } });
        return;
      }

      await writeAuditLog(db, {
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        action: 'external_app.delete',
        entityType: 'external_app',
        entityId: id,
        status: 'SUCCESS',
        ...extractRequestMeta(req),
        metadata: { nameId: deleted.rows[0].name_id },
      });

      res.json({ ok: true });
    } catch (error) {
      console.error('[ZENPRO APPS] Delete failed:', error);
      res.status(500).json({ error: { code: 'APPS_DELETE_ERROR', message: 'Gagal menghapus aplikasi eksternal.' } });
    }
  });

  return router;
}
