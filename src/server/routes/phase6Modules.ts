import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { extractYouTubeVideoId } from '../../shared/builderSchema';
import type {
  AcademicCalendarItem,
  AdminDownloadItem,
  AdminEventItem,
  AdminGalleryAlbum,
  DownloadCategoryItem,
  EventCategoryItem,
  PublicDownloadItem,
  PublicEventItem,
  PublicGalleryAlbum,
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
import { writeAuditLog } from '../services/auditService';
import {
  buildStorageKey,
  getPublicMediaUrl,
  LocalStorageDriver,
  validateUploadedFile,
} from '../storage/storageDriver';

const uuidSchema = z.string().uuid('Format ID tidak valid.');

const createEventSchema = z.object({
  slug: z
    .string()
    .trim()
    .regex(/^[a-z0-9-]{3,160}$/, 'Slug hanya boleh huruf kecil, angka, dan tanda hubung.')
    .optional(),
  categoryId: z.string().uuid().nullable().optional(),
  startsAt: z.string().trim().min(10, 'Tanggal mulai wajib diisi.'),
  endsAt: z.string().trim().nullable().optional(),
  location: z.string().trim().max(200).nullable().optional(),
  status: z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED']).optional().default('DRAFT'),
  titleId: z.string().trim().min(3, 'Judul agenda (ID) minimal 3 karakter.').max(200),
  descriptionId: z.string().trim().min(5, 'Deskripsi agenda (ID) wajib diisi.').max(5000),
  titleEn: z.string().trim().max(200).optional().default(''),
  descriptionEn: z.string().trim().max(5000).optional().default(''),
});

const updateEventSchema = createEventSchema.partial();

const createCalendarSchema = z.object({
  academicYear: z.string().trim().min(4).max(32),
  titleId: z.string().trim().min(3).max(200),
  titleEn: z.string().trim().max(200).optional().nullable(),
  startDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/),
  isPublished: z.boolean().optional().default(true),
});

const createGallerySchema = z.object({
  slug: z
    .string()
    .trim()
    .regex(/^[a-z0-9-]{3,140}$/, 'Slug album tidak valid.')
    .optional(),
  galleryType: z.enum(['PHOTO', 'VIDEO']).default('PHOTO'),
  category: z.string().trim().max(96).nullable().optional(),
  isVisible: z.boolean().optional().default(false),
  titleId: z.string().trim().min(3, 'Judul album (ID) minimal 3 karakter.').max(180),
  descriptionId: z.string().trim().max(2000).nullable().optional(),
  titleEn: z.string().trim().max(180).optional().default(''),
  descriptionEn: z.string().trim().max(2000).nullable().optional(),
});

const addGalleryItemSchema = z.object({
  mediaId: z.string().uuid().nullable().optional(),
  youtubeUrl: z.string().trim().max(512).nullable().optional(),
  captionId: z.string().trim().max(255).nullable().optional(),
  captionEn: z.string().trim().max(255).nullable().optional(),
  sortOrder: z.number().int().min(0).max(1000).optional().default(0),
});

const createDownloadSchema = z.object({
  categoryId: z.string().uuid('Kategori dokumen wajib dipilih.'),
  mediaAssetId: z.string().uuid('Berkas media wajib dipilih.'),
  titleId: z.string().trim().min(3, 'Judul dokumen minimal 3 karakter.').max(200),
  titleEn: z.string().trim().max(200).nullable().optional(),
  descriptionId: z.string().trim().max(2000).nullable().optional(),
  descriptionEn: z.string().trim().max(2000).nullable().optional(),
  isApproved: z.boolean().optional().default(false),
  isActive: z.boolean().optional().default(true),
});

const updateDownloadSchema = z.object({
  categoryId: z.string().uuid().optional(),
  titleId: z.string().trim().min(3).max(200).optional(),
  titleEn: z.string().trim().max(200).nullable().optional(),
  descriptionId: z.string().trim().max(2000).nullable().optional(),
  descriptionEn: z.string().trim().max(2000).nullable().optional(),
  isApproved: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
});

function parseLocale(raw: unknown): 'id' | 'en' {
  return String(raw || '').toLowerCase() === 'en' ? 'en' : 'id';
}

function slugify(input: string): string {
  const base = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  const rand = crypto.randomBytes(2).toString('hex');
  return `${base || 'item'}-${rand}`;
}

function toIsoDate(val: Date | string | null): string {
  if (!val) return '';
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  return String(val).slice(0, 10);
}

export function createPublicPhase6Router(db: DbClient, config: AppConfig): Router {
  const router = Router();
  const storage = new LocalStorageDriver(config.storageLocalRoot);

  // Public Events & Academic Calendar (PUBLISHED only)
  router.get('/events', async (req: Request, res: Response) => {
    try {
      const locale = parseLocale(req.query.locale);
      const [eventsRes, calRes, catRes] = await Promise.all([
        db.query<{
          id: string;
          slug: string;
          starts_at: Date | string;
          ends_at: Date | string | null;
          location: string | null;
          cat_id_name: string | null;
          cat_en_name: string | null;
          cat_color: string | null;
          ti_title: string | null;
          ti_desc: string | null;
          te_title: string | null;
          te_desc: string | null;
        }>(
          `SELECT e.id, e.slug, e.starts_at, e.ends_at, e.location,
                  c.name_id AS cat_id_name, c.name_en AS cat_en_name, c.color AS cat_color,
                  ti.title AS ti_title, ti.description AS ti_desc,
                  te.title AS te_title, te.description AS te_desc
           FROM events e
           LEFT JOIN event_categories c ON c.id = e.category_id
           LEFT JOIN event_translations ti ON ti.event_id = e.id AND ti.locale = 'id'
           LEFT JOIN event_translations te ON te.event_id = e.id AND te.locale = 'en'
           WHERE e.status = 'PUBLISHED' AND e.deleted_at IS NULL
           ORDER BY e.starts_at ASC
           LIMIT 100`
        ),
        db.query<{
          id: string;
          academic_year: string;
          title_id: string;
          title_en: string | null;
          start_date: Date | string;
          end_date: Date | string;
          is_published: boolean;
        }>(
          `SELECT id, academic_year, title_id, title_en, start_date, end_date, is_published
           FROM academic_calendars
           WHERE is_published = TRUE
           ORDER BY start_date ASC
           LIMIT 100`
        ),
        db.query<{ id: string; slug: string; name_id: string; name_en: string; color: string }>(
          'SELECT id, slug, name_id, name_en, color FROM event_categories ORDER BY name_id ASC'
        ),
      ]);

      const events: PublicEventItem[] = eventsRes.rows.map((r) => ({
        id: r.id,
        slug: r.slug,
        categoryName: locale === 'en' ? r.cat_en_name || r.cat_id_name : r.cat_id_name,
        categoryColor: r.cat_color || '#1D4ED8',
        title: locale === 'en' && r.te_title?.trim() ? r.te_title : r.ti_title || r.slug,
        description: locale === 'en' && r.te_desc?.trim() ? r.te_desc : r.ti_desc || '',
        startsAt: new Date(r.starts_at).toISOString(),
        endsAt: r.ends_at ? new Date(r.ends_at).toISOString() : null,
        location: r.location,
      }));

      const calendars: AcademicCalendarItem[] = calRes.rows.map((c) => ({
        id: c.id,
        academicYear: c.academic_year,
        titleId: c.title_id,
        titleEn: c.title_en,
        title: locale === 'en' && c.title_en?.trim() ? c.title_en : c.title_id,
        startDate: toIsoDate(c.start_date),
        endDate: toIsoDate(c.end_date),
        isPublished: c.is_published,
      }));

      res.json({
        events,
        calendars,
        categories: catRes.rows.map((c) => ({
          id: c.id,
          slug: c.slug,
          nameId: c.name_id,
          nameEn: c.name_en,
          color: c.color,
        })),
      });
    } catch (error) {
      console.error('[ZENPRO EVENTS] Public events load failed:', error);
      res.status(500).json({ error: { code: 'EVENTS_ERROR', message: 'Gagal memuat agenda sekolah.' } });
    }
  });

  // Public Galleries (is_visible = TRUE only)
  router.get('/galleries', async (req: Request, res: Response) => {
    try {
      const locale = parseLocale(req.query.locale);
      const [albumsRes, itemsRes] = await Promise.all([
        db.query<{
          id: string;
          slug: string;
          gallery_type: string;
          category: string | null;
          ti_title: string | null;
          ti_desc: string | null;
          te_title: string | null;
          te_desc: string | null;
        }>(
          `SELECT g.id, g.slug, g.gallery_type, g.category,
                  ti.title AS ti_title, ti.description AS ti_desc,
                  te.title AS te_title, te.description AS te_desc
           FROM galleries g
           LEFT JOIN gallery_translations ti ON ti.gallery_id = g.id AND ti.locale = 'id'
           LEFT JOIN gallery_translations te ON te.gallery_id = g.id AND te.locale = 'en'
           WHERE g.is_visible = TRUE AND g.deleted_at IS NULL
           ORDER BY g.created_at DESC`
        ),
        db.query<{
          id: string;
          gallery_id: string;
          media_id: string | null;
          media_vis: string | null;
          youtube_url: string | null;
          caption_id: string | null;
          caption_en: string | null;
          sort_order: number;
        }>(
          `SELECT gi.id, gi.gallery_id, gi.media_id, m.visibility AS media_vis,
                  gi.youtube_url, gi.caption_id, gi.caption_en, gi.sort_order
           FROM gallery_items gi
           LEFT JOIN media_assets m ON m.id = gi.media_id AND m.deleted_at IS NULL
           ORDER BY gi.sort_order ASC, gi.created_at ASC`
        ),
      ]);

      const albums: PublicGalleryAlbum[] = albumsRes.rows.map((a) => ({
        id: a.id,
        slug: a.slug,
        galleryType: a.gallery_type === 'VIDEO' ? 'VIDEO' : 'PHOTO',
        category: a.category,
        title: locale === 'en' && a.te_title?.trim() ? a.te_title : a.ti_title || a.slug,
        description: locale === 'en' && a.te_desc?.trim() ? a.te_desc : a.ti_desc,
        items: itemsRes.rows
          .filter((i) => i.gallery_id === a.id)
          .map((i) => ({
            id: i.id,
            mediaId: i.media_id,
            imageUrl:
              i.media_id && i.media_vis === 'PUBLIC' ? getPublicMediaUrl(i.media_id, 'PUBLIC') : null,
            youtubeUrl: i.youtube_url,
            youtubeVideoId: i.youtube_url ? extractYouTubeVideoId(i.youtube_url) : null,
            captionId: i.caption_id,
            captionEn: i.caption_en,
            caption: locale === 'en' && i.caption_en?.trim() ? i.caption_en : i.caption_id,
            sortOrder: i.sort_order,
          })),
      }));

      res.json({ items: albums });
    } catch (error) {
      console.error('[ZENPRO GALLERY] Public gallery load failed:', error);
      res.status(500).json({ error: { code: 'GALLERY_ERROR', message: 'Gagal memuat galeri sekolah.' } });
    }
  });

  // Public Download Center (APPROVED & ACTIVE & PUBLIC media only)
  router.get('/downloads', async (req: Request, res: Response) => {
    try {
      const locale = parseLocale(req.query.locale);
      const [docsRes, catsRes] = await Promise.all([
        db.query<{
          id: string;
          category_id: string;
          cat_name_id: string;
          cat_name_en: string;
          title_id: string;
          title_en: string | null;
          description_id: string | null;
          description_en: string | null;
          published_at: Date | string | null;
          original_filename: string;
          mime_type: string;
          size_bytes: number | string;
        }>(
          `SELECT d.id, d.category_id, c.name_id AS cat_name_id, c.name_en AS cat_name_en,
                  d.title_id, d.title_en, d.description_id, d.description_en, d.published_at,
                  m.original_filename, m.mime_type, m.size_bytes
           FROM download_documents d
           JOIN download_categories c ON c.id = d.category_id
           JOIN media_assets m ON m.id = d.media_asset_id AND m.deleted_at IS NULL
           WHERE d.is_approved = TRUE AND d.is_active = TRUE AND d.deleted_at IS NULL
             AND m.visibility = 'PUBLIC'
           ORDER BY d.published_at DESC NULLS LAST, d.created_at DESC`
        ),
        db.query<{ id: string; slug: string; name_id: string; name_en: string }>(
          'SELECT id, slug, name_id, name_en FROM download_categories ORDER BY name_id ASC'
        ),
      ]);

      const items: PublicDownloadItem[] = docsRes.rows.map((r) => ({
        id: r.id,
        categoryId: r.category_id,
        categoryName: locale === 'en' ? r.cat_name_en || r.cat_name_id : r.cat_name_id,
        title: locale === 'en' && r.title_en?.trim() ? r.title_en : r.title_id,
        description: locale === 'en' && r.description_en?.trim() ? r.description_en : r.description_id,
        originalFilename: r.original_filename,
        mimeType: r.mime_type,
        sizeBytes: Number(r.size_bytes),
        publishedAt: r.published_at ? new Date(r.published_at).toISOString() : null,
        downloadUrl: `/api/v1/public/downloads/${r.id}/file`,
      }));

      res.json({
        items,
        categories: catsRes.rows.map((c) => ({
          id: c.id,
          slug: c.slug,
          nameId: c.name_id,
          nameEn: c.name_en,
        })),
      });
    } catch (error) {
      console.error('[ZENPRO DOWNLOADS] Public downloads load failed:', error);
      res.status(500).json({ error: { code: 'DOWNLOADS_ERROR', message: 'Gagal memuat pusat unduhan.' } });
    }
  });

  // Safe Public Download Endpoint (STRICTLY approved + active + PUBLIC visibility)
  router.get('/downloads/:id/file', async (req: Request, res: Response) => {
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Dokumen tidak ditemukan.' } });
      return;
    }

    try {
      const docRes = await db.query<{
        storage_key: string;
        original_filename: string;
        mime_type: string;
      }>(
        `SELECT m.storage_key, m.original_filename, m.mime_type
         FROM download_documents d
         JOIN media_assets m ON m.id = d.media_asset_id AND m.deleted_at IS NULL
         WHERE d.id = $1 AND d.is_approved = TRUE AND d.is_active = TRUE AND d.deleted_at IS NULL
           AND m.visibility = 'PUBLIC'
         LIMIT 1`,
        [idCheck.data]
      );

      if (docRes.rows.length === 0) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Dokumen tidak tersedia untuk publik.' } });
        return;
      }

      const file = docRes.rows[0];
      const buf = await storage.read(file.storage_key);
      res.setHeader('Content-Type', file.mime_type);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${file.original_filename.replace(/"/g, '')}"`
      );
      res.send(buf);
    } catch (error) {
      console.error('[ZENPRO DOWNLOADS] File stream failed:', error);
      res.status(500).json({ error: { code: 'DOWNLOAD_STREAM_ERROR', message: 'Gagal mengunduh dokumen.' } });
    }
  });

  return router;
}

export function createAdminEventsRouter(db: DbClient): Router {
  const router = Router();
  router.use(requireAuth(db));
  router.use(requireCsrf(db));
  router.use(requirePermission(db, 'events.manage'));

  router.get('/', async (_req: AuthenticatedRequest, res) => {
    try {
      const [eventsRes, calRes, catRes] = await Promise.all([
        db.query<{
          id: string;
          slug: string;
          category_id: string | null;
          cat_name: string | null;
          starts_at: Date | string;
          ends_at: Date | string | null;
          location: string | null;
          status: string;
          updated_at: Date | string;
          ti_title: string | null;
          ti_desc: string | null;
          te_title: string | null;
          te_desc: string | null;
        }>(
          `SELECT e.id, e.slug, e.category_id, c.name_id AS cat_name, e.starts_at, e.ends_at,
                  e.location, e.status, e.updated_at,
                  ti.title AS ti_title, ti.description AS ti_desc,
                  te.title AS te_title, te.description AS te_desc
           FROM events e
           LEFT JOIN event_categories c ON c.id = e.category_id
           LEFT JOIN event_translations ti ON ti.event_id = e.id AND ti.locale = 'id'
           LEFT JOIN event_translations te ON te.event_id = e.id AND te.locale = 'en'
           WHERE e.deleted_at IS NULL
           ORDER BY e.starts_at DESC`
        ),
        db.query<{
          id: string;
          academic_year: string;
          title_id: string;
          title_en: string | null;
          start_date: Date | string;
          end_date: Date | string;
          is_published: boolean;
        }>('SELECT id, academic_year, title_id, title_en, start_date, end_date, is_published FROM academic_calendars ORDER BY start_date DESC'),
        db.query<{ id: string; slug: string; name_id: string; name_en: string; color: string }>(
          'SELECT id, slug, name_id, name_en, color FROM event_categories ORDER BY name_id ASC'
        ),
      ]);

      const items: AdminEventItem[] = eventsRes.rows.map((r) => ({
        id: r.id,
        slug: r.slug,
        categoryId: r.category_id,
        categoryName: r.cat_name,
        startsAt: new Date(r.starts_at).toISOString(),
        endsAt: r.ends_at ? new Date(r.ends_at).toISOString() : null,
        location: r.location,
        status: r.status as AdminEventItem['status'],
        titleId: r.ti_title || '',
        descriptionId: r.ti_desc || '',
        titleEn: r.te_title || '',
        descriptionEn: r.te_desc || '',
        updatedAt: new Date(r.updated_at).toISOString(),
      }));

      const calendars: AcademicCalendarItem[] = calRes.rows.map((c) => ({
        id: c.id,
        academicYear: c.academic_year,
        titleId: c.title_id,
        titleEn: c.title_en,
        title: c.title_id,
        startDate: toIsoDate(c.start_date),
        endDate: toIsoDate(c.end_date),
        isPublished: c.is_published,
      }));

      const categories: EventCategoryItem[] = catRes.rows.map((c) => ({
        id: c.id,
        slug: c.slug,
        nameId: c.name_id,
        nameEn: c.name_en,
        color: c.color,
      }));

      res.json({ items, calendars, categories });
    } catch (error) {
      console.error('[ZENPRO EVENTS ADMIN] List failed:', error);
      res.status(500).json({ error: { code: 'EVENTS_ADMIN_ERROR', message: 'Gagal memuat data agenda.' } });
    }
  });

  router.post('/', async (req: AuthenticatedRequest, res) => {
    const parsed = createEventSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Data agenda tidak valid.' },
      });
      return;
    }

    const d = parsed.data;
    const actor = req.auth!.user;
    const id = crypto.randomUUID();
    const slug = d.slug || slugify(d.titleId);

    try {
      await db.transaction(async (tx) => {
        await tx.query(
          `INSERT INTO events (id, slug, category_id, starts_at, ends_at, location, status)
           VALUES ($1, $2, $3, $4::timestamptz, $5::timestamptz, $6, $7)`,
          [id, slug, d.categoryId || null, d.startsAt, d.endsAt || null, d.location || null, d.status]
        );
        await tx.query(
          `INSERT INTO event_translations (id, event_id, locale, title, description)
           VALUES ($1, $2, 'id', $3, $4)`,
          [crypto.randomUUID(), id, d.titleId, d.descriptionId]
        );
        if (d.titleEn.trim() || d.descriptionEn.trim()) {
          await tx.query(
            `INSERT INTO event_translations (id, event_id, locale, title, description)
             VALUES ($1, $2, 'en', $3, $4)`,
            [crypto.randomUUID(), id, d.titleEn || d.titleId, d.descriptionEn || d.descriptionId]
          );
        }
        await writeAuditLog(tx, {
          actorUserId: actor.id,
          actorEmail: actor.email,
          action: 'events.create',
          entityType: 'event',
          entityId: id,
          status: 'SUCCESS',
          ...extractRequestMeta(req),
          metadata: { slug, status: d.status },
        });
      });

      res.status(201).json({ id, slug, status: d.status });
    } catch (error) {
      console.error('[ZENPRO EVENTS ADMIN] Create failed:', error);
      res.status(409).json({ error: { code: 'EVENT_CREATE_ERROR', message: 'Gagal menyimpan agenda (slug mungkin duplikat).' } });
    }
  });

  router.patch('/:id', async (req: AuthenticatedRequest, res) => {
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: { code: 'INVALID_ID', message: 'ID agenda tidak valid.' } });
      return;
    }
    const parsed = updateEventSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Data pembaruan agenda tidak valid.' } });
      return;
    }

    const d = parsed.data;
    const actor = req.auth!.user;
    try {
      const ok = await db.transaction(async (tx) => {
        const exists = await tx.query<{ id: string }>(
          'SELECT id FROM events WHERE id = $1 AND deleted_at IS NULL',
          [idCheck.data]
        );
        if (exists.rows.length === 0) return false;

        await tx.query(
          `UPDATE events
           SET category_id = COALESCE($1, category_id),
               starts_at = COALESCE($2::timestamptz, starts_at),
               ends_at = COALESCE($3::timestamptz, ends_at),
               location = COALESCE($4, location),
               status = COALESCE($5, status),
               updated_at = NOW()
           WHERE id = $6`,
          [
            d.categoryId !== undefined ? d.categoryId : null,
            d.startsAt ?? null,
            d.endsAt ?? null,
            d.location ?? null,
            d.status ?? null,
            idCheck.data,
          ]
        );

        if (d.titleId !== undefined && d.descriptionId !== undefined) {
          await tx.query(
            `INSERT INTO event_translations (id, event_id, locale, title, description)
             VALUES ($1, $2, 'id', $3, $4)
             ON CONFLICT (event_id, locale) DO UPDATE SET title = EXCLUDED.title, description = EXCLUDED.description`,
            [crypto.randomUUID(), idCheck.data, d.titleId, d.descriptionId]
          );
        }
        if (d.titleEn !== undefined && d.descriptionEn !== undefined) {
          await tx.query(
            `INSERT INTO event_translations (id, event_id, locale, title, description)
             VALUES ($1, $2, 'en', $3, $4)
             ON CONFLICT (event_id, locale) DO UPDATE SET title = EXCLUDED.title, description = EXCLUDED.description`,
            [crypto.randomUUID(), idCheck.data, d.titleEn, d.descriptionEn]
          );
        }

        await writeAuditLog(tx, {
          actorUserId: actor.id,
          actorEmail: actor.email,
          action: 'events.update',
          entityType: 'event',
          entityId: idCheck.data,
          status: 'SUCCESS',
          ...extractRequestMeta(req),
          metadata: { status: d.status },
        });
        return true;
      });
      if (!ok) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Agenda tidak ditemukan.' } });
        return;
      }
      res.json({ ok: true, id: idCheck.data });
    } catch (error) {
      console.error('[ZENPRO EVENTS ADMIN] Update failed:', error);
      res.status(500).json({ error: { code: 'EVENT_UPDATE_ERROR', message: 'Gagal memperbarui agenda.' } });
    }
  });

  router.delete('/:id', async (req: AuthenticatedRequest, res) => {
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: { code: 'INVALID_ID', message: 'ID agenda tidak valid.' } });
      return;
    }
    await db.query('UPDATE events SET deleted_at = NOW(), updated_at = NOW() WHERE id = $1', [idCheck.data]);
    res.json({ ok: true });
  });

  router.post('/calendars', async (req: AuthenticatedRequest, res) => {
    const parsed = createCalendarSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Data kalender tidak valid.' } });
      return;
    }
    const d = parsed.data;
    const id = crypto.randomUUID();
    await db.query(
      `INSERT INTO academic_calendars (id, academic_year, title_id, title_en, start_date, end_date, is_published)
       VALUES ($1, $2, $3, $4, $5::date, $6::date, $7)`,
      [id, d.academicYear, d.titleId, d.titleEn || null, d.startDate, d.endDate, d.isPublished]
    );
    res.status(201).json({ id, ...d });
  });

  router.delete('/calendars/:id', async (req: AuthenticatedRequest, res) => {
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: { code: 'INVALID_ID', message: 'ID kalender tidak valid.' } });
      return;
    }
    await db.query('DELETE FROM academic_calendars WHERE id = $1', [idCheck.data]);
    res.json({ ok: true });
  });

  return router;
}

export function createAdminGalleryRouter(db: DbClient): Router {
  const router = Router();
  router.use(requireAuth(db));
  router.use(requireCsrf(db));
  router.use(requirePermission(db, 'gallery.manage'));

  router.get('/', async (_req: AuthenticatedRequest, res) => {
    try {
      const [albumsRes, itemsRes] = await Promise.all([
        db.query<{
          id: string;
          slug: string;
          gallery_type: string;
          category: string | null;
          is_visible: boolean;
          updated_at: Date | string;
          ti_title: string | null;
          ti_desc: string | null;
          te_title: string | null;
          te_desc: string | null;
        }>(
          `SELECT g.id, g.slug, g.gallery_type, g.category, g.is_visible, g.updated_at,
                  ti.title AS ti_title, ti.description AS ti_desc,
                  te.title AS te_title, te.description AS te_desc
           FROM galleries g
           LEFT JOIN gallery_translations ti ON ti.gallery_id = g.id AND ti.locale = 'id'
           LEFT JOIN gallery_translations te ON te.gallery_id = g.id AND te.locale = 'en'
           WHERE g.deleted_at IS NULL
           ORDER BY g.created_at DESC`
        ),
        db.query<{
          id: string;
          gallery_id: string;
          media_id: string | null;
          media_vis: string | null;
          youtube_url: string | null;
          caption_id: string | null;
          caption_en: string | null;
          sort_order: number;
        }>(
          `SELECT gi.id, gi.gallery_id, gi.media_id, m.visibility AS media_vis,
                  gi.youtube_url, gi.caption_id, gi.caption_en, gi.sort_order
           FROM gallery_items gi
           LEFT JOIN media_assets m ON m.id = gi.media_id AND m.deleted_at IS NULL
           ORDER BY gi.sort_order ASC, gi.created_at ASC`
        ),
      ]);

      const items: AdminGalleryAlbum[] = albumsRes.rows.map((a) => ({
        id: a.id,
        slug: a.slug,
        galleryType: a.gallery_type === 'VIDEO' ? 'VIDEO' : 'PHOTO',
        category: a.category,
        isVisible: a.is_visible,
        titleId: a.ti_title || '',
        descriptionId: a.ti_desc,
        titleEn: a.te_title || '',
        descriptionEn: a.te_desc,
        updatedAt: new Date(a.updated_at).toISOString(),
        items: itemsRes.rows
          .filter((i) => i.gallery_id === a.id)
          .map((i) => ({
            id: i.id,
            mediaId: i.media_id,
            imageUrl:
              i.media_id && i.media_vis === 'PUBLIC' ? getPublicMediaUrl(i.media_id, 'PUBLIC') : null,
            youtubeUrl: i.youtube_url,
            youtubeVideoId: i.youtube_url ? extractYouTubeVideoId(i.youtube_url) : null,
            captionId: i.caption_id,
            captionEn: i.caption_en,
            caption: i.caption_id,
            sortOrder: i.sort_order,
          })),
      }));

      res.json({ items });
    } catch (error) {
      console.error('[ZENPRO GALLERY ADMIN] List failed:', error);
      res.status(500).json({ error: { code: 'GALLERY_ADMIN_ERROR', message: 'Gagal memuat galeri.' } });
    }
  });

  router.post('/', async (req: AuthenticatedRequest, res) => {
    const parsed = createGallerySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Data album tidak valid.' } });
      return;
    }
    const d = parsed.data;
    const actor = req.auth!.user;
    const id = crypto.randomUUID();
    const slug = d.slug || slugify(d.titleId);

    try {
      await db.transaction(async (tx) => {
        await tx.query(
          `INSERT INTO galleries (id, slug, gallery_type, category, is_visible)
           VALUES ($1, $2, $3, $4, $5)`,
          [id, slug, d.galleryType, d.category || null, d.isVisible]
        );
        await tx.query(
          `INSERT INTO gallery_translations (id, gallery_id, locale, title, description)
           VALUES ($1, $2, 'id', $3, $4)`,
          [crypto.randomUUID(), id, d.titleId, d.descriptionId || null]
        );
        if (d.titleEn.trim()) {
          await tx.query(
            `INSERT INTO gallery_translations (id, gallery_id, locale, title, description)
             VALUES ($1, $2, 'en', $3, $4)`,
            [crypto.randomUUID(), id, d.titleEn, d.descriptionEn || null]
          );
        }
        await writeAuditLog(tx, {
          actorUserId: actor.id,
          actorEmail: actor.email,
          action: 'gallery.create',
          entityType: 'gallery',
          entityId: id,
          status: 'SUCCESS',
          ...extractRequestMeta(req),
          metadata: { slug, galleryType: d.galleryType, isVisible: d.isVisible },
        });
      });
      res.status(201).json({ id, slug });
    } catch (error) {
      console.error('[ZENPRO GALLERY ADMIN] Create failed:', error);
      res.status(409).json({ error: { code: 'GALLERY_CREATE_ERROR', message: 'Gagal membuat album galeri.' } });
    }
  });

  router.patch('/:id', async (req: AuthenticatedRequest, res) => {
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: { code: 'INVALID_ID', message: 'ID album tidak valid.' } });
      return;
    }
    const isVisible = typeof req.body?.isVisible === 'boolean' ? req.body.isVisible : undefined;
    if (isVisible === undefined) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Status visibilitas wajib diisi.' } });
      return;
    }
    await db.query('UPDATE galleries SET is_visible = $1, updated_at = NOW() WHERE id = $2 AND deleted_at IS NULL', [
      isVisible,
      idCheck.data,
    ]);
    res.json({ ok: true, id: idCheck.data, isVisible });
  });

  router.delete('/:id', async (req: AuthenticatedRequest, res) => {
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: { code: 'INVALID_ID', message: 'ID album tidak valid.' } });
      return;
    }
    await db.query('UPDATE galleries SET deleted_at = NOW(), updated_at = NOW() WHERE id = $1', [idCheck.data]);
    res.json({ ok: true });
  });

  router.post('/:id/items', async (req: AuthenticatedRequest, res) => {
    const albumIdCheck = uuidSchema.safeParse(req.params.id);
    if (!albumIdCheck.success) {
      res.status(400).json({ error: { code: 'INVALID_ID', message: 'ID album tidak valid.' } });
      return;
    }
    const parsed = addGalleryItemSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Item galeri tidak valid.' } });
      return;
    }
    const d = parsed.data;
    if (!d.mediaId && !d.youtubeUrl) {
      res.status(400).json({ error: { code: 'MEDIA_OR_YOUTUBE_REQUIRED', message: 'Pilih foto dari Media Library atau masukkan URL YouTube.' } });
      return;
    }
    if (d.youtubeUrl && !extractYouTubeVideoId(d.youtubeUrl)) {
      res.status(400).json({ error: { code: 'INVALID_YOUTUBE_URL', message: 'Hanya URL YouTube resmi yang valid yang diizinkan.' } });
      return;
    }
    if (d.mediaId) {
      const m = await db.query<{ visibility: string }>(
        'SELECT visibility FROM media_assets WHERE id = $1 AND deleted_at IS NULL',
        [d.mediaId]
      );
      if (m.rows.length === 0 || m.rows[0].visibility !== 'PUBLIC') {
        res.status(400).json({ error: { code: 'PUBLIC_MEDIA_REQUIRED', message: 'Galeri hanya dapat menggunakan media berstatus PUBLIC.' } });
        return;
      }
    }

    const itemId = crypto.randomUUID();
    await db.query(
      `INSERT INTO gallery_items (id, gallery_id, media_id, youtube_url, caption_id, caption_en, sort_order)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [itemId, albumIdCheck.data, d.mediaId || null, d.youtubeUrl || null, d.captionId || null, d.captionEn || null, d.sortOrder]
    );
    res.status(201).json({ id: itemId });
  });

  router.delete('/items/:itemId', async (req: AuthenticatedRequest, res) => {
    const itemIdCheck = uuidSchema.safeParse(req.params.itemId);
    if (!itemIdCheck.success) {
      res.status(400).json({ error: { code: 'INVALID_ID', message: 'ID item tidak valid.' } });
      return;
    }
    await db.query('DELETE FROM gallery_items WHERE id = $1', [itemIdCheck.data]);
    res.json({ ok: true });
  });

  return router;
}

export function createAdminDownloadsRouter(db: DbClient, config: AppConfig): Router {
  const router = Router();
  const storage = new LocalStorageDriver(config.storageLocalRoot);

  router.use(requireAuth(db));
  router.use(requireCsrf(db));
  router.use(requirePermission(db, 'downloads.manage'));

  router.get('/', async (_req: AuthenticatedRequest, res) => {
    try {
      const [docsRes, catsRes] = await Promise.all([
        db.query<{
          id: string;
          category_id: string;
          cat_name: string;
          media_asset_id: string;
          original_filename: string;
          mime_type: string;
          size_bytes: number | string;
          title_id: string;
          title_en: string | null;
          description_id: string | null;
          description_en: string | null;
          is_approved: boolean;
          is_active: boolean;
          published_at: Date | string | null;
          updated_at: Date | string;
        }>(
          `SELECT d.id, d.category_id, c.name_id AS cat_name, d.media_asset_id,
                  m.original_filename, m.mime_type, m.size_bytes,
                  d.title_id, d.title_en, d.description_id, d.description_en,
                  d.is_approved, d.is_active, d.published_at, d.updated_at
           FROM download_documents d
           JOIN download_categories c ON c.id = d.category_id
           JOIN media_assets m ON m.id = d.media_asset_id
           WHERE d.deleted_at IS NULL
           ORDER BY d.created_at DESC`
        ),
        db.query<{ id: string; slug: string; name_id: string; name_en: string }>(
          'SELECT id, slug, name_id, name_en FROM download_categories ORDER BY name_id ASC'
        ),
      ]);

      const items: AdminDownloadItem[] = docsRes.rows.map((r) => ({
        id: r.id,
        categoryId: r.category_id,
        categoryName: r.cat_name,
        mediaAssetId: r.media_asset_id,
        originalFilename: r.original_filename,
        mimeType: r.mime_type,
        sizeBytes: Number(r.size_bytes),
        titleId: r.title_id,
        titleEn: r.title_en,
        descriptionId: r.description_id,
        descriptionEn: r.description_en,
        isApproved: r.is_approved,
        isActive: r.is_active,
        publishedAt: r.published_at ? new Date(r.published_at).toISOString() : null,
        updatedAt: new Date(r.updated_at).toISOString(),
      }));

      const categories: DownloadCategoryItem[] = catsRes.rows.map((c) => ({
        id: c.id,
        slug: c.slug,
        nameId: c.name_id,
        nameEn: c.name_en,
      }));

      res.json({ items, categories });
    } catch (error) {
      console.error('[ZENPRO DOWNLOADS ADMIN] List failed:', error);
      res.status(500).json({ error: { code: 'DOWNLOADS_ADMIN_ERROR', message: 'Gagal memuat dokumen unduhan.' } });
    }
  });

  // Upload a new document directly into PUBLIC media storage & create download_document record
  router.post('/upload', upload.single('file'), async (req: AuthenticatedRequest, res) => {
    try {
      if (!req.file) {
        res.status(400).json({ error: { code: 'FILE_REQUIRED', message: 'Pilih berkas dokumen terlebih dahulu.' } });
        return;
      }
      const categoryId = String(req.body?.categoryId || '').trim();
      const titleId = String(req.body?.titleId || '').trim();
      const titleEn = String(req.body?.titleEn || '').trim() || null;
      const descriptionId = String(req.body?.descriptionId || '').trim() || null;
      const isApproved = String(req.body?.isApproved || 'false') === 'true';

      if (!uuidSchema.safeParse(categoryId).success || titleId.length < 3) {
        res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Kategori dan judul dokumen (min. 3 karakter) wajib diisi.' } });
        return;
      }

      const validated = validateUploadedFile(req.file.buffer, req.file.originalname, req.file.mimetype);
      if (!validated.valid) {
        res.status(400).json({ error: { code: 'INVALID_FILE', message: validated.reason } });
        return;
      }

      const actor = req.auth!.user;
      const mediaId = crypto.randomUUID();
      const docId = crypto.randomUUID();
      const storageKey = buildStorageKey('PUBLIC', mediaId, validated.extension);
      await storage.save(storageKey, req.file.buffer);

      try {
        await db.transaction(async (tx) => {
          await tx.query(
            `INSERT INTO media_assets (
               id, visibility, original_filename, storage_key, mime_type, size_bytes, checksum_sha256, uploaded_by_id
             ) VALUES ($1, 'PUBLIC', $2, $3, $4, $5, $6, $7)`,
            [
              mediaId,
              validated.safeOriginalFilename,
              storageKey,
              validated.detectedMime,
              req.file!.buffer.length,
              validated.checksumSha256,
              actor.id,
            ]
          );
          await tx.query(
            `INSERT INTO download_documents (
               id, category_id, title_id, title_en, description_id, media_asset_id, is_approved, is_active, published_at
             ) VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE, CASE WHEN $7 = TRUE THEN NOW() ELSE NULL END)`,
            [docId, categoryId, titleId, titleEn, descriptionId, mediaId, isApproved]
          );
          await writeAuditLog(tx, {
            actorUserId: actor.id,
            actorEmail: actor.email,
            action: 'downloads.create',
            entityType: 'download_document',
            entityId: docId,
            status: 'SUCCESS',
            ...extractRequestMeta(req),
            metadata: { titleId, isApproved, mimeType: validated.detectedMime },
          });
        });
      } catch (dbErr) {
        await storage.remove(storageKey).catch(() => {});
        throw dbErr;
      }

      res.status(201).json({ id: docId, mediaAssetId: mediaId, isApproved });
    } catch (error) {
      console.error('[ZENPRO DOWNLOADS ADMIN] Upload failed:', error);
      res.status(500).json({ error: { code: 'DOWNLOAD_UPLOAD_ERROR', message: 'Gagal mengunggah dokumen unduhan.' } });
    }
  });

  router.post('/', async (req: AuthenticatedRequest, res) => {
    const parsed = createDownloadSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Data dokumen tidak valid.' } });
      return;
    }
    const d = parsed.data;
    const mediaRes = await db.query<{ visibility: string }>(
      'SELECT visibility FROM media_assets WHERE id = $1 AND deleted_at IS NULL',
      [d.mediaAssetId]
    );
    if (mediaRes.rows.length === 0 || mediaRes.rows[0].visibility !== 'PUBLIC') {
      res.status(400).json({ error: { code: 'PUBLIC_MEDIA_REQUIRED', message: 'Pusat Download hanya dapat menautkan media berstatus PUBLIC.' } });
      return;
    }
    const id = crypto.randomUUID();
    await db.query(
      `INSERT INTO download_documents (
         id, category_id, title_id, title_en, description_id, description_en, media_asset_id, is_approved, is_active, published_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, CASE WHEN $8 = TRUE THEN NOW() ELSE NULL END)`,
      [id, d.categoryId, d.titleId, d.titleEn || null, d.descriptionId || null, d.descriptionEn || null, d.mediaAssetId, d.isApproved, d.isActive]
    );
    res.status(201).json({ id, isApproved: d.isApproved });
  });

  router.patch('/:id', async (req: AuthenticatedRequest, res) => {
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: { code: 'INVALID_ID', message: 'ID dokumen tidak valid.' } });
      return;
    }
    const parsed = updateDownloadSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Data pembaruan dokumen tidak valid.' } });
      return;
    }
    const d = parsed.data;
    const actor = req.auth!.user;
    await db.query(
      `UPDATE download_documents
       SET category_id = COALESCE($1, category_id),
           title_id = COALESCE($2, title_id),
           title_en = COALESCE($3, title_en),
           description_id = COALESCE($4, description_id),
           description_en = COALESCE($5, description_en),
           is_approved = COALESCE($6, is_approved),
           is_active = COALESCE($7, is_active),
           published_at = CASE WHEN $6 = TRUE AND published_at IS NULL THEN NOW() ELSE published_at END,
           updated_at = NOW()
       WHERE id = $8 AND deleted_at IS NULL`,
      [
        d.categoryId ?? null,
        d.titleId ?? null,
        d.titleEn ?? null,
        d.descriptionId ?? null,
        d.descriptionEn ?? null,
        d.isApproved ?? null,
        d.isActive ?? null,
        idCheck.data,
      ]
    );
    await writeAuditLog(db, {
      actorUserId: actor.id,
      actorEmail: actor.email,
      action: 'downloads.update',
      entityType: 'download_document',
      entityId: idCheck.data,
      status: 'SUCCESS',
      ...extractRequestMeta(req),
      metadata: { isApproved: d.isApproved, isActive: d.isActive },
    });
    res.json({ ok: true, id: idCheck.data });
  });

  router.delete('/:id', async (req: AuthenticatedRequest, res) => {
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: { code: 'INVALID_ID', message: 'ID dokumen tidak valid.' } });
      return;
    }
    await db.query('UPDATE download_documents SET deleted_at = NOW(), updated_at = NOW() WHERE id = $1', [idCheck.data]);
    res.json({ ok: true });
  });

  return router;
}
