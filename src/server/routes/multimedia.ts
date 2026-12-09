import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import {
  SOCIAL_PLATFORM_LABELS,
  type MultimediaStatus,
  type MultimediaVideoItem,
  type PublicMultimediaVideo,
  type PublicSocialMediaPost,
  type SocialContentType,
  type SocialMediaPostItem,
  type SocialPlatform,
} from '../../shared/multimediaTypes';
import {
  isAllowedExternalThumbnailUrl,
  parseSocialMediaUrl,
  parseYouTubeUrl,
} from '../../shared/multimediaValidator';
import type { DbClient } from '../db/client';
import {
  extractRequestMeta,
  requireAuth,
  requireCsrf,
  requirePermission,
  type AuthenticatedRequest,
} from '../middleware/auth';
import { hasAnyPermission, hasPermission } from '../security/rbac';
import { writeAuditLog } from '../services/auditService';
import { previewSocialMediaUrl, previewYouTubeUrl } from '../services/multimediaService';

const uuidSchema = z.string().uuid('Format ID tidak valid.');

const previewUrlSchema = z.object({
  url: z.string().trim().min(5, 'URL wajib diisi.').max(500),
  skipNetwork: z.boolean().optional(),
});

const createVideoSchema = z.object({
  youtubeUrl: z.string().trim().min(5, 'Link YouTube wajib diisi.').max(500),
  title: z.string().trim().min(3, 'Judul video minimal 3 karakter.').max(200),
  description: z.string().trim().max(2000).optional().default(''),
  category: z.string().trim().min(2).max(96).optional().default('Kegiatan Sekolah'),
  thumbnailUrl: z.string().trim().max(512).nullable().optional(),
  submitAction: z.enum(['DRAFT', 'PENDING_REVIEW', 'PUBLISHED']).optional().default('DRAFT'),
  displayOrder: z.number().int().min(0).max(9999).optional().default(0),
  isFeatured: z.boolean().optional().default(false),
  isVisible: z.boolean().optional().default(true),
  embedAvailable: z.boolean().optional().default(true),
  metadata: z.record(z.string(), z.unknown()).optional().default({}),
});

const patchVideoSchema = z.object({
  youtubeUrl: z.string().trim().min(5).max(500).optional(),
  title: z.string().trim().min(3).max(200).optional(),
  description: z.string().trim().max(2000).optional(),
  category: z.string().trim().min(2).max(96).optional(),
  thumbnailUrl: z.string().trim().max(512).nullable().optional(),
  displayOrder: z.number().int().min(0).max(9999).optional(),
  isFeatured: z.boolean().optional(),
  isVisible: z.boolean().optional(),
  embedAvailable: z.boolean().optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

const createSocialSchema = z.object({
  originalUrl: z.string().trim().min(5, 'Link postingan media sosial wajib diisi.').max(500),
  title: z.string().trim().min(3, 'Judul postingan minimal 3 karakter.').max(200),
  caption: z.string().trim().max(2000).optional().default(''),
  category: z.string().trim().min(2).max(96).optional().default('Aktivitas Sekolah'),
  thumbnailUrl: z.string().trim().max(512).nullable().optional(),
  submitAction: z.enum(['DRAFT', 'PENDING_REVIEW', 'PUBLISHED']).optional().default('DRAFT'),
  displayOrder: z.number().int().min(0).max(9999).optional().default(0),
  isFeatured: z.boolean().optional().default(false),
  isVisible: z.boolean().optional().default(true),
  embedAvailable: z.boolean().optional().default(true),
  metadata: z.record(z.string(), z.unknown()).optional().default({}),
});

const patchSocialSchema = z.object({
  originalUrl: z.string().trim().min(5).max(500).optional(),
  title: z.string().trim().min(3).max(200).optional(),
  caption: z.string().trim().max(2000).optional(),
  category: z.string().trim().min(2).max(96).optional(),
  thumbnailUrl: z.string().trim().max(512).nullable().optional(),
  displayOrder: z.number().int().min(0).max(9999).optional(),
  isFeatured: z.boolean().optional(),
  isVisible: z.boolean().optional(),
  embedAvailable: z.boolean().optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

const reviewActionSchema = z.object({
  decision: z.enum(['APPROVE_PUBLISH', 'REJECT', 'ARCHIVE', 'RESTORE_DRAFT']),
  rejectionReason: z.string().trim().max(1000).optional().default(''),
});

interface VideoDbRow {
  id: string;
  title: string;
  description: string;
  youtube_url: string;
  video_id: string;
  embed_url: string;
  thumbnail_url: string | null;
  category: string;
  author_id: string | null;
  author_name: string | null;
  author_email: string | null;
  reviewer_id: string | null;
  reviewer_name: string | null;
  status: string;
  rejection_reason: string | null;
  published_at: Date | string | null;
  display_order: number;
  is_featured: boolean;
  is_visible: boolean;
  embed_available: boolean;
  metadata_json: unknown;
  created_at: Date | string;
  updated_at: Date | string;
}

interface SocialDbRow {
  id: string;
  platform: string;
  content_type: string;
  original_url: string;
  embed_url: string | null;
  title: string;
  caption: string;
  thumbnail_url: string | null;
  category: string;
  author_id: string | null;
  author_name: string | null;
  author_email: string | null;
  reviewer_id: string | null;
  reviewer_name: string | null;
  status: string;
  rejection_reason: string | null;
  published_at: Date | string | null;
  display_order: number;
  is_featured: boolean;
  is_visible: boolean;
  embed_available: boolean;
  metadata_json: unknown;
  created_at: Date | string;
  updated_at: Date | string;
}

function parseMeta(raw: unknown): Record<string, unknown> {
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return {};
    }
  }
  return raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
}

function mapVideoRow(r: VideoDbRow): MultimediaVideoItem {
  return {
    id: r.id,
    title: r.title,
    description: r.description || '',
    youtubeUrl: r.youtube_url,
    videoId: r.video_id,
    embedUrl: r.embed_url,
    thumbnailUrl: r.thumbnail_url,
    category: r.category,
    authorId: r.author_id,
    authorName: r.author_name,
    authorEmail: r.author_email,
    reviewerId: r.reviewer_id,
    reviewerName: r.reviewer_name,
    status: r.status as MultimediaStatus,
    rejectionReason: r.rejection_reason,
    publishedAt: r.published_at ? new Date(r.published_at).toISOString() : null,
    displayOrder: Number(r.display_order || 0),
    isFeatured: Boolean(r.is_featured),
    isVisible: Boolean(r.is_visible),
    embedAvailable: Boolean(r.embed_available),
    metadata: parseMeta(r.metadata_json),
    createdAt: new Date(r.created_at).toISOString(),
    updatedAt: new Date(r.updated_at).toISOString(),
  };
}

function mapSocialRow(r: SocialDbRow): SocialMediaPostItem {
  const platform = (['INSTAGRAM', 'FACEBOOK', 'TIKTOK', 'X'].includes(r.platform)
    ? r.platform
    : 'INSTAGRAM') as SocialPlatform;
  return {
    id: r.id,
    platform,
    platformLabel: SOCIAL_PLATFORM_LABELS[platform],
    contentType: (['POST', 'REEL', 'VIDEO', 'SHORT'].includes(r.content_type)
      ? r.content_type
      : 'POST') as SocialContentType,
    originalUrl: r.original_url,
    embedUrl: r.embed_url,
    title: r.title,
    caption: r.caption || '',
    thumbnailUrl: r.thumbnail_url,
    category: r.category,
    authorId: r.author_id,
    authorName: r.author_name,
    authorEmail: r.author_email,
    reviewerId: r.reviewer_id,
    reviewerName: r.reviewer_name,
    status: r.status as MultimediaStatus,
    rejectionReason: r.rejection_reason,
    publishedAt: r.published_at ? new Date(r.published_at).toISOString() : null,
    displayOrder: Number(r.display_order || 0),
    isFeatured: Boolean(r.is_featured),
    isVisible: Boolean(r.is_visible),
    embedAvailable: Boolean(r.embed_available),
    metadata: parseMeta(r.metadata_json),
    createdAt: new Date(r.created_at).toISOString(),
    updatedAt: new Date(r.updated_at).toISOString(),
  };
}

async function loadVideoById(db: DbClient, id: string): Promise<MultimediaVideoItem | null> {
  const res = await db.query<VideoDbRow>(
    `SELECT v.*, a.full_name AS author_name, a.email AS author_email, rv.full_name AS reviewer_name
     FROM multimedia_videos v
     LEFT JOIN users a ON a.id = v.author_id
     LEFT JOIN users rv ON rv.id = v.reviewer_id
     WHERE v.id = $1 AND v.deleted_at IS NULL`,
    [id]
  );
  return res.rows[0] ? mapVideoRow(res.rows[0]) : null;
}

async function loadSocialById(db: DbClient, id: string): Promise<SocialMediaPostItem | null> {
  const res = await db.query<SocialDbRow>(
    `SELECT s.*, a.full_name AS author_name, a.email AS author_email, rv.full_name AS reviewer_name
     FROM social_media_posts s
     LEFT JOIN users a ON a.id = s.author_id
     LEFT JOIN users rv ON rv.id = s.reviewer_id
     WHERE s.id = $1 AND s.deleted_at IS NULL`,
    [id]
  );
  return res.rows[0] ? mapSocialRow(res.rows[0]) : null;
}

export function createPublicMultimediaRouter(db: DbClient): Router {
  const router = Router();

  router.get('/videos', async (req, res) => {
    try {
      const limit = Math.min(24, Math.max(1, Number.parseInt(String(req.query.limit || '12'), 10) || 12));
      const rows = await db.query<{
        id: string;
        title: string;
        description: string;
        youtube_url: string;
        video_id: string;
        embed_url: string;
        thumbnail_url: string | null;
        category: string;
        author_name: string | null;
        published_at: Date | string | null;
        display_order: number;
        is_featured: boolean;
        embed_available: boolean;
      }>(
        `SELECT v.id, v.title, v.description, v.youtube_url, v.video_id, v.embed_url,
                v.thumbnail_url, v.category, a.full_name AS author_name,
                v.published_at, v.display_order, v.is_featured, v.embed_available
         FROM multimedia_videos v
         LEFT JOIN users a ON a.id = v.author_id
         WHERE v.status = 'PUBLISHED' AND v.is_visible = TRUE AND v.deleted_at IS NULL
         ORDER BY v.is_featured DESC, v.display_order ASC, v.published_at DESC NULLS LAST, v.created_at DESC
         LIMIT $1`,
        [limit]
      );

      const items: PublicMultimediaVideo[] = rows.rows.map((r) => ({
        id: r.id,
        title: r.title,
        description: r.description || '',
        youtubeUrl: r.youtube_url,
        videoId: r.video_id,
        embedUrl: r.embed_url,
        thumbnailUrl: r.thumbnail_url,
        category: r.category,
        authorName: r.author_name,
        publishedAt: r.published_at ? new Date(r.published_at).toISOString() : null,
        displayOrder: Number(r.display_order || 0),
        isFeatured: Boolean(r.is_featured),
        embedAvailable: Boolean(r.embed_available),
      }));

      res.json({ items });
    } catch (error) {
      console.error('[ZENPRO PUBLIC] Failed to list multimedia videos:', error);
      res.status(500).json({ error: { code: 'PUBLIC_VIDEOS_ERROR', message: 'Gagal memuat daftar video.' } });
    }
  });

  router.get('/social', async (req, res) => {
    try {
      const limit = Math.min(24, Math.max(1, Number.parseInt(String(req.query.limit || '12'), 10) || 12));
      const platformFilter = typeof req.query.platform === 'string' ? req.query.platform.toUpperCase() : '';
      const hasPlatformFilter = ['INSTAGRAM', 'FACEBOOK', 'TIKTOK', 'X'].includes(platformFilter);

      const rows = await db.query<{
        id: string;
        platform: string;
        content_type: string;
        original_url: string;
        embed_url: string | null;
        title: string;
        caption: string;
        thumbnail_url: string | null;
        category: string;
        author_name: string | null;
        published_at: Date | string | null;
        display_order: number;
        is_featured: boolean;
        embed_available: boolean;
      }>(
        hasPlatformFilter
          ? `SELECT s.id, s.platform, s.content_type, s.original_url, s.embed_url,
                    s.title, s.caption, s.thumbnail_url, s.category, a.full_name AS author_name,
                    s.published_at, s.display_order, s.is_featured, s.embed_available
             FROM social_media_posts s
             LEFT JOIN users a ON a.id = s.author_id
             WHERE s.status = 'PUBLISHED' AND s.is_visible = TRUE AND s.deleted_at IS NULL AND s.platform = $2
             ORDER BY s.is_featured DESC, s.display_order ASC, s.published_at DESC NULLS LAST, s.created_at DESC
             LIMIT $1`
          : `SELECT s.id, s.platform, s.content_type, s.original_url, s.embed_url,
                    s.title, s.caption, s.thumbnail_url, s.category, a.full_name AS author_name,
                    s.published_at, s.display_order, s.is_featured, s.embed_available
             FROM social_media_posts s
             LEFT JOIN users a ON a.id = s.author_id
             WHERE s.status = 'PUBLISHED' AND s.is_visible = TRUE AND s.deleted_at IS NULL
             ORDER BY s.is_featured DESC, s.display_order ASC, s.published_at DESC NULLS LAST, s.created_at DESC
             LIMIT $1`,
        hasPlatformFilter ? [limit, platformFilter] : [limit]
      );

      const items: PublicSocialMediaPost[] = rows.rows.map((r) => {
        const platform = (['INSTAGRAM', 'FACEBOOK', 'TIKTOK', 'X'].includes(r.platform)
          ? r.platform
          : 'INSTAGRAM') as SocialPlatform;
        return {
          id: r.id,
          platform,
          platformLabel: SOCIAL_PLATFORM_LABELS[platform],
          contentType: (['POST', 'REEL', 'VIDEO', 'SHORT'].includes(r.content_type)
            ? r.content_type
            : 'POST') as SocialContentType,
          originalUrl: r.original_url,
          embedUrl: r.embed_url,
          title: r.title,
          caption: r.caption || '',
          thumbnailUrl: r.thumbnail_url,
          category: r.category,
          authorName: r.author_name,
          publishedAt: r.published_at ? new Date(r.published_at).toISOString() : null,
          displayOrder: Number(r.display_order || 0),
          isFeatured: Boolean(r.is_featured),
          embedAvailable: Boolean(r.embed_available),
        };
      });

      res.json({ items });
    } catch (error) {
      console.error('[ZENPRO PUBLIC] Failed to list social media posts:', error);
      res.status(500).json({ error: { code: 'PUBLIC_SOCIAL_ERROR', message: 'Gagal memuat postingan media sosial.' } });
    }
  });

  return router;
}

export function createAdminMultimediaRouter(db: DbClient): Router {
  const router = Router();
  router.use(requireAuth(db));
  router.use(requireCsrf(db));

  // Pending counts summary for review badge & contributor overview
  router.get('/summary', async (req: AuthenticatedRequest, res) => {
    const perms = req.auth!.user.permissions;
    if (!hasAnyPermission(perms, ['multimedia.view', 'social_media.view'])) {
      res.status(403).json({
        error: { code: 'FORBIDDEN', message: 'Anda tidak memiliki izin mengakses modul multimedia.' },
      });
      return;
    }

    try {
      const actorId = req.auth!.user.id;
      const [pendingVideos, pendingSocial, myVideos, mySocial] = await Promise.all([
        db.query<{ c: string }>(
          "SELECT COUNT(*)::text AS c FROM multimedia_videos WHERE status = 'PENDING_REVIEW' AND deleted_at IS NULL"
        ),
        db.query<{ c: string }>(
          "SELECT COUNT(*)::text AS c FROM social_media_posts WHERE status = 'PENDING_REVIEW' AND deleted_at IS NULL"
        ),
        db.query<{ c: string }>(
          'SELECT COUNT(*)::text AS c FROM multimedia_videos WHERE author_id = $1 AND deleted_at IS NULL',
          [actorId]
        ),
        db.query<{ c: string }>(
          'SELECT COUNT(*)::text AS c FROM social_media_posts WHERE author_id = $1 AND deleted_at IS NULL',
          [actorId]
        ),
      ]);

      res.json({
        pendingVideos: Number.parseInt(pendingVideos.rows[0]?.c || '0', 10),
        pendingSocial: Number.parseInt(pendingSocial.rows[0]?.c || '0', 10),
        myVideos: Number.parseInt(myVideos.rows[0]?.c || '0', 10),
        mySocial: Number.parseInt(mySocial.rows[0]?.c || '0', 10),
      });
    } catch (error) {
      console.error('[ZENPRO MULTIMEDIA] Summary failed:', error);
      res.status(500).json({ error: { code: 'MULTIMEDIA_SUMMARY_ERROR', message: 'Gagal memuat ringkasan multimedia.' } });
    }
  });

  // ==========================================================================
  // YOUTUBE VIDEO MANAGER ENDPOINTS
  // ==========================================================================

  router.post('/videos/preview', async (req: AuthenticatedRequest, res) => {
    const perms = req.auth!.user.permissions;
    if (!hasAnyPermission(perms, ['multimedia.create', 'multimedia.edit_own', 'multimedia.edit_all'])) {
      res.status(403).json({
        error: { code: 'FORBIDDEN', message: 'Anda tidak memiliki izin mempratinjau video YouTube.' },
      });
      return;
    }

    const parsed = previewUrlSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'URL tidak valid.' },
      });
      return;
    }

    const preview = await previewYouTubeUrl(parsed.data.url, { skipNetwork: parsed.data.skipNetwork });
    if (!preview.ok) {
      res.status(400).json({ error: { code: preview.code, message: preview.message } });
      return;
    }
    res.json(preview.data);
  });

  router.get('/videos', requirePermission(db, 'multimedia.view'), async (req: AuthenticatedRequest, res) => {
    try {
      const actor = req.auth!.user;
      const scope = String(req.query.scope || 'all').toLowerCase();
      const statusFilter = typeof req.query.status === 'string' ? req.query.status.toUpperCase() : '';
      const categoryFilter = typeof req.query.category === 'string' ? req.query.category.trim() : '';

      const canReviewOrManageAll = hasAnyPermission(actor.permissions, [
        'multimedia.edit_all',
        'multimedia.review',
        'multimedia.publish',
        'multimedia.delete_all',
      ]);

      const conditions = ['v.deleted_at IS NULL'];
      const params: unknown[] = [];

      if (scope === 'mine') {
        params.push(actor.id);
        conditions.push(`v.author_id = $${params.length}`);
      } else if (scope === 'pending') {
        if (!hasAnyPermission(actor.permissions, ['multimedia.review', 'multimedia.publish'])) {
          res.status(403).json({
            error: { code: 'FORBIDDEN', message: 'Anda tidak memiliki izin meninjau antrean persetujuan video.' },
          });
          return;
        }
        conditions.push("v.status = 'PENDING_REVIEW'");
      } else if (!canReviewOrManageAll) {
        // Contributors see their own items plus published school videos
        params.push(actor.id);
        conditions.push(`(v.author_id = $${params.length} OR v.status = 'PUBLISHED')`);
      }

      if (['DRAFT', 'PENDING_REVIEW', 'PUBLISHED', 'REJECTED', 'ARCHIVED'].includes(statusFilter)) {
        params.push(statusFilter);
        conditions.push(`v.status = $${params.length}`);
      }

      if (categoryFilter) {
        params.push(categoryFilter);
        conditions.push(`v.category = $${params.length}`);
      }

      const rows = await db.query<VideoDbRow>(
        `SELECT v.*, a.full_name AS author_name, a.email AS author_email, rv.full_name AS reviewer_name
         FROM multimedia_videos v
         LEFT JOIN users a ON a.id = v.author_id
         LEFT JOIN users rv ON rv.id = v.reviewer_id
         WHERE ${conditions.join(' AND ')}
         ORDER BY v.is_featured DESC, v.display_order ASC, v.created_at DESC
         LIMIT 100`,
        params
      );

      res.json({ items: rows.rows.map(mapVideoRow) });
    } catch (error) {
      console.error('[ZENPRO MULTIMEDIA] List videos failed:', error);
      res.status(500).json({ error: { code: 'VIDEOS_LIST_ERROR', message: 'Gagal memuat daftar video.' } });
    }
  });

  router.post('/videos', requirePermission(db, 'multimedia.create'), async (req: AuthenticatedRequest, res) => {
    const parsed = createVideoSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Data video tidak valid.' },
      });
      return;
    }

    const yt = parseYouTubeUrl(parsed.data.youtubeUrl);
    if (!yt.ok) {
      res.status(400).json({ error: { code: yt.code, message: yt.message } });
      return;
    }

    const actor = req.auth!.user;
    const canPublish = hasPermission(actor.permissions, 'multimedia.publish');
    const canManageOrder = hasPermission(actor.permissions, 'multimedia.manage_order');
    const canManageFeatured = hasPermission(actor.permissions, 'multimedia.manage_featured');

    if (parsed.data.submitAction === 'PUBLISHED' && !canPublish) {
      res.status(403).json({
        error: {
          code: 'PUBLISH_FORBIDDEN',
          message: 'Anda tidak memiliki izin menerbitkan langsung. Simpan sebagai draft atau ajukan untuk ditinjau.',
        },
      });
      return;
    }

    const status: MultimediaStatus = parsed.data.submitAction;
    const safeThumb =
      parsed.data.thumbnailUrl && isAllowedExternalThumbnailUrl(parsed.data.thumbnailUrl)
        ? parsed.data.thumbnailUrl
        : yt.data.defaultThumbnailUrl;
    const displayOrder = canManageOrder ? parsed.data.displayOrder : 0;
    const isFeatured = canManageFeatured ? parsed.data.isFeatured : false;
    const isVisible = canManageOrder || canPublish ? parsed.data.isVisible : true;
    const id = crypto.randomUUID();

    try {
      await db.query(
        `INSERT INTO multimedia_videos (
          id, title, description, youtube_url, video_id, embed_url, thumbnail_url,
          category, author_id, reviewer_id, status, published_at,
          display_order, is_featured, is_visible, embed_available, metadata_json
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7,
          $8, $9, $10, $11, $12,
          $13, $14, $15, $16, $17::jsonb
        )`,
        [
          id,
          parsed.data.title,
          parsed.data.description,
          yt.data.canonicalUrl,
          yt.data.videoId,
          yt.data.embedUrl,
          safeThumb,
          parsed.data.category,
          actor.id,
          status === 'PUBLISHED' ? actor.id : null,
          status,
          status === 'PUBLISHED' ? new Date().toISOString() : null,
          displayOrder,
          isFeatured,
          isVisible,
          parsed.data.embedAvailable,
          JSON.stringify({ ...parsed.data.metadata, contentType: yt.data.contentType }),
        ]
      );

      await writeAuditLog(db, {
        actorUserId: actor.id,
        actorEmail: actor.email,
        action: 'multimedia.video.create',
        entityType: 'multimedia_video',
        entityId: id,
        status: 'SUCCESS',
        ...extractRequestMeta(req),
        metadata: { videoId: yt.data.videoId, status, category: parsed.data.category },
      });

      const created = await loadVideoById(db, id);
      res.status(201).json(created);
    } catch (error) {
      console.error('[ZENPRO MULTIMEDIA] Create video failed:', error);
      res.status(500).json({ error: { code: 'VIDEO_CREATE_ERROR', message: 'Gagal menyimpan video YouTube.' } });
    }
  });

  router.patch('/videos/:id', async (req: AuthenticatedRequest, res) => {
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: { code: 'INVALID_ID', message: 'ID video tidak valid.' } });
      return;
    }

    const parsed = patchVideoSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Perubahan video tidak valid.' },
      });
      return;
    }

    const existing = await loadVideoById(db, idCheck.data);
    if (!existing) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Video tidak ditemukan.' } });
      return;
    }

    const actor = req.auth!.user;
    const canEditAll = hasPermission(actor.permissions, 'multimedia.edit_all');
    const canEditOwn = hasPermission(actor.permissions, 'multimedia.edit_own');
    const canManageOrder = hasPermission(actor.permissions, 'multimedia.manage_order');
    const canManageFeatured = hasPermission(actor.permissions, 'multimedia.manage_featured');
    const canPublish = hasPermission(actor.permissions, 'multimedia.publish');
    const isOwner = existing.authorId === actor.id;

    if (!canEditAll && !(canEditOwn && isOwner)) {
      await writeAuditLog(db, {
        actorUserId: actor.id,
        actorEmail: actor.email,
        action: 'multimedia.video.edit_denied',
        entityType: 'multimedia_video',
        entityId: existing.id,
        status: 'DENIED',
        ...extractRequestMeta(req),
        metadata: { ownerId: existing.authorId },
      });
      res.status(403).json({
        error: {
          code: 'FORBIDDEN',
          message: 'Anda hanya dapat mengedit video milik Anda sendiri.',
        },
      });
      return;
    }

    if (!canEditAll && !canPublish && existing.status === 'PUBLISHED') {
      res.status(403).json({
        error: {
          code: 'PUBLISHED_EDIT_FORBIDDEN',
          message: 'Video yang sudah terbit hanya dapat diedit oleh Pengelola Konten atau Administrator.',
        },
      });
      return;
    }

    if (parsed.data.displayOrder !== undefined && !canManageOrder) {
      res.status(403).json({
        error: { code: 'FORBIDDEN', message: 'Anda tidak memiliki izin mengatur urutan tampil video.' },
      });
      return;
    }
    if (parsed.data.isFeatured !== undefined && !canManageFeatured) {
      res.status(403).json({
        error: { code: 'FORBIDDEN', message: 'Anda tidak memiliki izin mengatur video unggulan.' },
      });
      return;
    }
    if (parsed.data.isVisible !== undefined && !canManageOrder && !canPublish) {
      res.status(403).json({
        error: { code: 'FORBIDDEN', message: 'Anda tidak memiliki izin mengubah visibilitas video.' },
      });
      return;
    }

    let nextYoutubeUrl = existing.youtubeUrl;
    let nextVideoId = existing.videoId;
    let nextEmbedUrl = existing.embedUrl;
    let nextThumb = existing.thumbnailUrl;

    if (parsed.data.youtubeUrl) {
      const yt = parseYouTubeUrl(parsed.data.youtubeUrl);
      if (!yt.ok) {
        res.status(400).json({ error: { code: yt.code, message: yt.message } });
        return;
      }
      nextYoutubeUrl = yt.data.canonicalUrl;
      nextVideoId = yt.data.videoId;
      nextEmbedUrl = yt.data.embedUrl;
      if (!parsed.data.thumbnailUrl) {
        nextThumb = yt.data.defaultThumbnailUrl;
      }
    }

    if (parsed.data.thumbnailUrl !== undefined) {
      if (parsed.data.thumbnailUrl === null || parsed.data.thumbnailUrl === '') {
        nextThumb = `https://i.ytimg.com/vi/${nextVideoId}/hqdefault.jpg`;
      } else if (isAllowedExternalThumbnailUrl(parsed.data.thumbnailUrl)) {
        nextThumb = parsed.data.thumbnailUrl;
      } else {
        res.status(400).json({
          error: { code: 'INVALID_THUMBNAIL', message: 'URL thumbnail tidak berasal dari sumber resmi yang diizinkan.' },
        });
        return;
      }
    }

    // If a contributor edits a rejected item, reset it back to DRAFT so they can resubmit cleanly
    const nextStatus = !canEditAll && existing.status === 'REJECTED' ? 'DRAFT' : existing.status;

    try {
      await db.query(
        `UPDATE multimedia_videos
         SET title = $1,
             description = $2,
             youtube_url = $3,
             video_id = $4,
             embed_url = $5,
             thumbnail_url = $6,
             category = $7,
             display_order = $8,
             is_featured = $9,
             is_visible = $10,
             embed_available = $11,
             metadata_json = $12::jsonb,
             status = $13,
             updated_at = NOW()
         WHERE id = $14`,
        [
          parsed.data.title ?? existing.title,
          parsed.data.description ?? existing.description,
          nextYoutubeUrl,
          nextVideoId,
          nextEmbedUrl,
          nextThumb,
          parsed.data.category ?? existing.category,
          parsed.data.displayOrder ?? existing.displayOrder,
          parsed.data.isFeatured ?? existing.isFeatured,
          parsed.data.isVisible ?? existing.isVisible,
          parsed.data.embedAvailable ?? existing.embedAvailable,
          JSON.stringify(parsed.data.metadata ? { ...existing.metadata, ...parsed.data.metadata } : existing.metadata),
          nextStatus,
          existing.id,
        ]
      );

      await writeAuditLog(db, {
        actorUserId: actor.id,
        actorEmail: actor.email,
        action: 'multimedia.video.update',
        entityType: 'multimedia_video',
        entityId: existing.id,
        status: 'SUCCESS',
        ...extractRequestMeta(req),
        metadata: { videoId: nextVideoId, status: nextStatus },
      });

      const updated = await loadVideoById(db, existing.id);
      res.json(updated);
    } catch (error) {
      console.error('[ZENPRO MULTIMEDIA] Update video failed:', error);
      res.status(500).json({ error: { code: 'VIDEO_UPDATE_ERROR', message: 'Gagal memperbarui video.' } });
    }
  });

  router.post('/videos/:id/submit', async (req: AuthenticatedRequest, res) => {
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: { code: 'INVALID_ID', message: 'ID video tidak valid.' } });
      return;
    }

    const existing = await loadVideoById(db, idCheck.data);
    if (!existing) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Video tidak ditemukan.' } });
      return;
    }

    const actor = req.auth!.user;
    const isOwner = existing.authorId === actor.id;
    const canEditAll = hasPermission(actor.permissions, 'multimedia.edit_all');
    const canCreateOrEditOwn = hasAnyPermission(actor.permissions, ['multimedia.create', 'multimedia.edit_own']);

    if (!canEditAll && !(isOwner && canCreateOrEditOwn)) {
      res.status(403).json({
        error: { code: 'FORBIDDEN', message: 'Anda tidak memiliki izin mengajukan publikasi video ini.' },
      });
      return;
    }

    if (existing.status !== 'DRAFT' && existing.status !== 'REJECTED') {
      res.status(400).json({
        error: { code: 'INVALID_STATE', message: 'Hanya video berstatus Draft atau Ditolak yang dapat diajukan.' },
      });
      return;
    }

    await db.query(
      `UPDATE multimedia_videos
       SET status = 'PENDING_REVIEW', rejection_reason = NULL, updated_at = NOW()
       WHERE id = $1`,
      [existing.id]
    );

    await writeAuditLog(db, {
      actorUserId: actor.id,
      actorEmail: actor.email,
      action: 'multimedia.video.submit_review',
      entityType: 'multimedia_video',
      entityId: existing.id,
      status: 'SUCCESS',
      ...extractRequestMeta(req),
    });

    res.json(await loadVideoById(db, existing.id));
  });

  router.post('/videos/:id/review', async (req: AuthenticatedRequest, res) => {
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: { code: 'INVALID_ID', message: 'ID video tidak valid.' } });
      return;
    }

    const parsed = reviewActionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Keputusan tinjauan tidak valid.' },
      });
      return;
    }

    const actor = req.auth!.user;
    const { decision, rejectionReason } = parsed.data;

    if (decision === 'APPROVE_PUBLISH' && !hasPermission(actor.permissions, 'multimedia.publish')) {
      res.status(403).json({
        error: { code: 'FORBIDDEN', message: 'Anda tidak memiliki izin menerbitkan video (multimedia.publish).' },
      });
      return;
    }
    if (
      (decision === 'REJECT' || decision === 'ARCHIVE' || decision === 'RESTORE_DRAFT') &&
      !hasAnyPermission(actor.permissions, ['multimedia.review', 'multimedia.publish'])
    ) {
      res.status(403).json({
        error: { code: 'FORBIDDEN', message: 'Anda tidak memiliki izin meninjau atau mengubah status video.' },
      });
      return;
    }
    if (decision === 'REJECT' && rejectionReason.trim().length < 5) {
      res.status(400).json({
        error: { code: 'REASON_REQUIRED', message: 'Mohon berikan catatan alasan penolakan minimal 5 karakter.' },
      });
      return;
    }

    const existing = await loadVideoById(db, idCheck.data);
    if (!existing) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Video tidak ditemukan.' } });
      return;
    }

    let nextStatus: MultimediaStatus = existing.status;
    let nextReason: string | null = null;
    let nextPublishedAt: string | null = existing.publishedAt;

    if (decision === 'APPROVE_PUBLISH') {
      nextStatus = 'PUBLISHED';
      nextPublishedAt = existing.publishedAt || new Date().toISOString();
    } else if (decision === 'REJECT') {
      nextStatus = 'REJECTED';
      nextReason = rejectionReason.trim();
    } else if (decision === 'ARCHIVE') {
      nextStatus = 'ARCHIVED';
    } else if (decision === 'RESTORE_DRAFT') {
      nextStatus = 'DRAFT';
    }

    await db.query(
      `UPDATE multimedia_videos
       SET status = $1,
           reviewer_id = $2,
           rejection_reason = $3,
           published_at = $4,
           updated_at = NOW()
       WHERE id = $5`,
      [nextStatus, actor.id, nextReason, nextPublishedAt, existing.id]
    );

    await writeAuditLog(db, {
      actorUserId: actor.id,
      actorEmail: actor.email,
      action: `multimedia.video.${decision.toLowerCase()}`,
      entityType: 'multimedia_video',
      entityId: existing.id,
      status: 'SUCCESS',
      ...extractRequestMeta(req),
      metadata: { fromStatus: existing.status, toStatus: nextStatus, hasReason: Boolean(nextReason) },
    });

    res.json(await loadVideoById(db, existing.id));
  });

  router.delete('/videos/:id', async (req: AuthenticatedRequest, res) => {
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: { code: 'INVALID_ID', message: 'ID video tidak valid.' } });
      return;
    }

    const existing = await loadVideoById(db, idCheck.data);
    if (!existing) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Video tidak ditemukan.' } });
      return;
    }

    const actor = req.auth!.user;
    const canDeleteAll = hasPermission(actor.permissions, 'multimedia.delete_all');
    const canDeleteOwn = hasPermission(actor.permissions, 'multimedia.delete_own');
    const isOwner = existing.authorId === actor.id;
    const isOwnDeletableStatus = existing.status === 'DRAFT' || existing.status === 'REJECTED';

    if (!canDeleteAll && !(canDeleteOwn && isOwner && isOwnDeletableStatus)) {
      await writeAuditLog(db, {
        actorUserId: actor.id,
        actorEmail: actor.email,
        action: 'multimedia.video.delete_denied',
        entityType: 'multimedia_video',
        entityId: existing.id,
        status: 'DENIED',
        ...extractRequestMeta(req),
        metadata: { ownerId: existing.authorId, currentStatus: existing.status },
      });
      res.status(403).json({
        error: {
          code: 'FORBIDDEN',
          message: isOwner && !isOwnDeletableStatus
            ? 'Kontributor hanya dapat menghapus video miliknya yang masih berstatus Draft atau Ditolak.'
            : 'Anda tidak memiliki izin menghapus video milik pengguna lain.',
        },
      });
      return;
    }

    await db.query('UPDATE multimedia_videos SET deleted_at = NOW(), updated_at = NOW() WHERE id = $1', [
      existing.id,
    ]);

    await writeAuditLog(db, {
      actorUserId: actor.id,
      actorEmail: actor.email,
      action: 'multimedia.video.delete',
      entityType: 'multimedia_video',
      entityId: existing.id,
      status: 'SUCCESS',
      ...extractRequestMeta(req),
      metadata: { title: existing.title },
    });

    res.json({ ok: true, id: existing.id });
  });

  // ==========================================================================
  // SOCIAL MEDIA POST PREVIEW MANAGER ENDPOINTS
  // ==========================================================================

  router.post('/social/preview', async (req: AuthenticatedRequest, res) => {
    const perms = req.auth!.user.permissions;
    if (!hasAnyPermission(perms, ['social_media.create', 'social_media.edit_own', 'social_media.edit_all'])) {
      res.status(403).json({
        error: { code: 'FORBIDDEN', message: 'Anda tidak memiliki izin mempratinjau postingan media sosial.' },
      });
      return;
    }

    const parsed = previewUrlSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'URL tidak valid.' },
      });
      return;
    }

    const preview = await previewSocialMediaUrl(parsed.data.url, { skipNetwork: parsed.data.skipNetwork });
    if (!preview.ok) {
      res.status(400).json({ error: { code: preview.code, message: preview.message } });
      return;
    }
    res.json(preview.data);
  });

  router.get('/social', requirePermission(db, 'social_media.view'), async (req: AuthenticatedRequest, res) => {
    try {
      const actor = req.auth!.user;
      const scope = String(req.query.scope || 'all').toLowerCase();
      const statusFilter = typeof req.query.status === 'string' ? req.query.status.toUpperCase() : '';
      const platformFilter = typeof req.query.platform === 'string' ? req.query.platform.toUpperCase() : '';

      const canReviewOrManageAll = hasAnyPermission(actor.permissions, [
        'social_media.edit_all',
        'social_media.review',
        'social_media.publish',
        'social_media.delete_all',
      ]);

      const conditions = ['s.deleted_at IS NULL'];
      const params: unknown[] = [];

      if (scope === 'mine') {
        params.push(actor.id);
        conditions.push(`s.author_id = $${params.length}`);
      } else if (scope === 'pending') {
        if (!hasAnyPermission(actor.permissions, ['social_media.review', 'social_media.publish'])) {
          res.status(403).json({
            error: { code: 'FORBIDDEN', message: 'Anda tidak memiliki izin meninjau antrean persetujuan media sosial.' },
          });
          return;
        }
        conditions.push("s.status = 'PENDING_REVIEW'");
      } else if (!canReviewOrManageAll) {
        params.push(actor.id);
        conditions.push(`(s.author_id = $${params.length} OR s.status = 'PUBLISHED')`);
      }

      if (['DRAFT', 'PENDING_REVIEW', 'PUBLISHED', 'REJECTED', 'ARCHIVED'].includes(statusFilter)) {
        params.push(statusFilter);
        conditions.push(`s.status = $${params.length}`);
      }

      if (['INSTAGRAM', 'FACEBOOK', 'TIKTOK', 'X'].includes(platformFilter)) {
        params.push(platformFilter);
        conditions.push(`s.platform = $${params.length}`);
      }

      const rows = await db.query<SocialDbRow>(
        `SELECT s.*, a.full_name AS author_name, a.email AS author_email, rv.full_name AS reviewer_name
         FROM social_media_posts s
         LEFT JOIN users a ON a.id = s.author_id
         LEFT JOIN users rv ON rv.id = s.reviewer_id
         WHERE ${conditions.join(' AND ')}
         ORDER BY s.is_featured DESC, s.display_order ASC, s.created_at DESC
         LIMIT 100`,
        params
      );

      res.json({ items: rows.rows.map(mapSocialRow) });
    } catch (error) {
      console.error('[ZENPRO MULTIMEDIA] List social posts failed:', error);
      res.status(500).json({ error: { code: 'SOCIAL_LIST_ERROR', message: 'Gagal memuat postingan media sosial.' } });
    }
  });

  router.post('/social', requirePermission(db, 'social_media.create'), async (req: AuthenticatedRequest, res) => {
    const parsed = createSocialSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Data postingan tidak valid.' },
      });
      return;
    }

    const social = parseSocialMediaUrl(parsed.data.originalUrl);
    if (!social.ok) {
      res.status(400).json({ error: { code: social.code, message: social.message } });
      return;
    }

    const actor = req.auth!.user;
    const canPublish = hasPermission(actor.permissions, 'social_media.publish');
    const canManageOrder = hasPermission(actor.permissions, 'social_media.manage_order');

    if (parsed.data.submitAction === 'PUBLISHED' && !canPublish) {
      res.status(403).json({
        error: {
          code: 'PUBLISH_FORBIDDEN',
          message: 'Anda tidak memiliki izin menerbitkan langsung. Simpan sebagai draft atau ajukan publikasi.',
        },
      });
      return;
    }

    const status: MultimediaStatus = parsed.data.submitAction;
    let safeThumb: string | null = null;
    if (parsed.data.thumbnailUrl) {
      if (!isAllowedExternalThumbnailUrl(parsed.data.thumbnailUrl)) {
        res.status(400).json({
          error: { code: 'INVALID_THUMBNAIL', message: 'URL thumbnail tidak berasal dari sumber resmi yang diizinkan.' },
        });
        return;
      }
      safeThumb = parsed.data.thumbnailUrl;
    }

    const displayOrder = canManageOrder ? parsed.data.displayOrder : 0;
    const isFeatured = canManageOrder ? parsed.data.isFeatured : false;
    const isVisible = canManageOrder || canPublish ? parsed.data.isVisible : true;
    const id = crypto.randomUUID();

    try {
      await db.query(
        `INSERT INTO social_media_posts (
          id, platform, content_type, original_url, embed_url, title, caption,
          thumbnail_url, category, author_id, reviewer_id, status, published_at,
          display_order, is_featured, is_visible, embed_available, metadata_json
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7,
          $8, $9, $10, $11, $12, $13,
          $14, $15, $16, $17, $18::jsonb
        )`,
        [
          id,
          social.data.platform,
          social.data.contentType,
          social.data.canonicalUrl,
          social.data.embedUrl,
          parsed.data.title,
          parsed.data.caption,
          safeThumb,
          parsed.data.category,
          actor.id,
          status === 'PUBLISHED' ? actor.id : null,
          status,
          status === 'PUBLISHED' ? new Date().toISOString() : null,
          displayOrder,
          isFeatured,
          isVisible,
          parsed.data.embedAvailable && Boolean(social.data.embedUrl),
          JSON.stringify({ ...parsed.data.metadata, externalId: social.data.externalId }),
        ]
      );

      await writeAuditLog(db, {
        actorUserId: actor.id,
        actorEmail: actor.email,
        action: 'social_media.post.create',
        entityType: 'social_media_post',
        entityId: id,
        status: 'SUCCESS',
        ...extractRequestMeta(req),
        metadata: { platform: social.data.platform, contentType: social.data.contentType, status },
      });

      res.status(201).json(await loadSocialById(db, id));
    } catch (error) {
      console.error('[ZENPRO MULTIMEDIA] Create social post failed:', error);
      res.status(500).json({ error: { code: 'SOCIAL_CREATE_ERROR', message: 'Gagal menyimpan postingan media sosial.' } });
    }
  });

  router.patch('/social/:id', async (req: AuthenticatedRequest, res) => {
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: { code: 'INVALID_ID', message: 'ID postingan tidak valid.' } });
      return;
    }

    const parsed = patchSocialSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Perubahan postingan tidak valid.' },
      });
      return;
    }

    const existing = await loadSocialById(db, idCheck.data);
    if (!existing) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Postingan media sosial tidak ditemukan.' } });
      return;
    }

    const actor = req.auth!.user;
    const canEditAll = hasPermission(actor.permissions, 'social_media.edit_all');
    const canEditOwn = hasPermission(actor.permissions, 'social_media.edit_own');
    const canManageOrder = hasPermission(actor.permissions, 'social_media.manage_order');
    const canPublish = hasPermission(actor.permissions, 'social_media.publish');
    const isOwner = existing.authorId === actor.id;

    if (!canEditAll && !(canEditOwn && isOwner)) {
      await writeAuditLog(db, {
        actorUserId: actor.id,
        actorEmail: actor.email,
        action: 'social_media.post.edit_denied',
        entityType: 'social_media_post',
        entityId: existing.id,
        status: 'DENIED',
        ...extractRequestMeta(req),
        metadata: { ownerId: existing.authorId },
      });
      res.status(403).json({
        error: {
          code: 'FORBIDDEN',
          message: 'Anda hanya dapat mengedit postingan media sosial milik Anda sendiri.',
        },
      });
      return;
    }

    if (!canEditAll && !canPublish && existing.status === 'PUBLISHED') {
      res.status(403).json({
        error: {
          code: 'PUBLISHED_EDIT_FORBIDDEN',
          message: 'Postingan yang sudah terbit hanya dapat diedit oleh Pengelola Konten atau Administrator.',
        },
      });
      return;
    }

    if ((parsed.data.displayOrder !== undefined || parsed.data.isFeatured !== undefined) && !canManageOrder) {
      res.status(403).json({
        error: { code: 'FORBIDDEN', message: 'Anda tidak memiliki izin mengatur urutan atau status unggulan.' },
      });
      return;
    }
    if (parsed.data.isVisible !== undefined && !canManageOrder && !canPublish) {
      res.status(403).json({
        error: { code: 'FORBIDDEN', message: 'Anda tidak memiliki izin mengubah visibilitas postingan.' },
      });
      return;
    }

    let nextPlatform = existing.platform;
    let nextContentType = existing.contentType;
    let nextOriginalUrl = existing.originalUrl;
    let nextEmbedUrl = existing.embedUrl;

    if (parsed.data.originalUrl) {
      const social = parseSocialMediaUrl(parsed.data.originalUrl);
      if (!social.ok) {
        res.status(400).json({ error: { code: social.code, message: social.message } });
        return;
      }
      nextPlatform = social.data.platform;
      nextContentType = social.data.contentType;
      nextOriginalUrl = social.data.canonicalUrl;
      nextEmbedUrl = social.data.embedUrl;
    }

    let nextThumb = existing.thumbnailUrl;
    if (parsed.data.thumbnailUrl !== undefined) {
      if (parsed.data.thumbnailUrl === null || parsed.data.thumbnailUrl === '') {
        nextThumb = null;
      } else if (isAllowedExternalThumbnailUrl(parsed.data.thumbnailUrl)) {
        nextThumb = parsed.data.thumbnailUrl;
      } else {
        res.status(400).json({
          error: { code: 'INVALID_THUMBNAIL', message: 'URL thumbnail tidak berasal dari sumber resmi yang diizinkan.' },
        });
        return;
      }
    }

    const nextStatus = !canEditAll && existing.status === 'REJECTED' ? 'DRAFT' : existing.status;

    try {
      await db.query(
        `UPDATE social_media_posts
         SET platform = $1,
             content_type = $2,
             original_url = $3,
             embed_url = $4,
             title = $5,
             caption = $6,
             thumbnail_url = $7,
             category = $8,
             display_order = $9,
             is_featured = $10,
             is_visible = $11,
             embed_available = $12,
             metadata_json = $13::jsonb,
             status = $14,
             updated_at = NOW()
         WHERE id = $15`,
        [
          nextPlatform,
          nextContentType,
          nextOriginalUrl,
          nextEmbedUrl,
          parsed.data.title ?? existing.title,
          parsed.data.caption ?? existing.caption,
          nextThumb,
          parsed.data.category ?? existing.category,
          parsed.data.displayOrder ?? existing.displayOrder,
          parsed.data.isFeatured ?? existing.isFeatured,
          parsed.data.isVisible ?? existing.isVisible,
          parsed.data.embedAvailable ?? existing.embedAvailable,
          JSON.stringify(parsed.data.metadata ? { ...existing.metadata, ...parsed.data.metadata } : existing.metadata),
          nextStatus,
          existing.id,
        ]
      );

      await writeAuditLog(db, {
        actorUserId: actor.id,
        actorEmail: actor.email,
        action: 'social_media.post.update',
        entityType: 'social_media_post',
        entityId: existing.id,
        status: 'SUCCESS',
        ...extractRequestMeta(req),
        metadata: { platform: nextPlatform, status: nextStatus },
      });

      res.json(await loadSocialById(db, existing.id));
    } catch (error) {
      console.error('[ZENPRO MULTIMEDIA] Update social post failed:', error);
      res.status(500).json({ error: { code: 'SOCIAL_UPDATE_ERROR', message: 'Gagal memperbarui postingan media sosial.' } });
    }
  });

  router.post('/social/:id/submit', async (req: AuthenticatedRequest, res) => {
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: { code: 'INVALID_ID', message: 'ID postingan tidak valid.' } });
      return;
    }

    const existing = await loadSocialById(db, idCheck.data);
    if (!existing) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Postingan media sosial tidak ditemukan.' } });
      return;
    }

    const actor = req.auth!.user;
    const isOwner = existing.authorId === actor.id;
    const canEditAll = hasPermission(actor.permissions, 'social_media.edit_all');
    const canCreateOrEditOwn = hasAnyPermission(actor.permissions, ['social_media.create', 'social_media.edit_own']);

    if (!canEditAll && !(isOwner && canCreateOrEditOwn)) {
      res.status(403).json({
        error: { code: 'FORBIDDEN', message: 'Anda tidak memiliki izin mengajukan publikasi postingan ini.' },
      });
      return;
    }

    if (existing.status !== 'DRAFT' && existing.status !== 'REJECTED') {
      res.status(400).json({
        error: { code: 'INVALID_STATE', message: 'Hanya postingan berstatus Draft atau Ditolak yang dapat diajukan.' },
      });
      return;
    }

    await db.query(
      `UPDATE social_media_posts
       SET status = 'PENDING_REVIEW', rejection_reason = NULL, updated_at = NOW()
       WHERE id = $1`,
      [existing.id]
    );

    await writeAuditLog(db, {
      actorUserId: actor.id,
      actorEmail: actor.email,
      action: 'social_media.post.submit_review',
      entityType: 'social_media_post',
      entityId: existing.id,
      status: 'SUCCESS',
      ...extractRequestMeta(req),
    });

    res.json(await loadSocialById(db, existing.id));
  });

  router.post('/social/:id/review', async (req: AuthenticatedRequest, res) => {
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: { code: 'INVALID_ID', message: 'ID postingan tidak valid.' } });
      return;
    }

    const parsed = reviewActionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Keputusan tinjauan tidak valid.' },
      });
      return;
    }

    const actor = req.auth!.user;
    const { decision, rejectionReason } = parsed.data;

    if (decision === 'APPROVE_PUBLISH' && !hasPermission(actor.permissions, 'social_media.publish')) {
      res.status(403).json({
        error: { code: 'FORBIDDEN', message: 'Anda tidak memiliki izin menerbitkan postingan media sosial.' },
      });
      return;
    }
    if (
      (decision === 'REJECT' || decision === 'ARCHIVE' || decision === 'RESTORE_DRAFT') &&
      !hasAnyPermission(actor.permissions, ['social_media.review', 'social_media.publish'])
    ) {
      res.status(403).json({
        error: { code: 'FORBIDDEN', message: 'Anda tidak memiliki izin meninjau postingan media sosial.' },
      });
      return;
    }
    if (decision === 'REJECT' && rejectionReason.trim().length < 5) {
      res.status(400).json({
        error: { code: 'REASON_REQUIRED', message: 'Mohon berikan catatan alasan penolakan minimal 5 karakter.' },
      });
      return;
    }

    const existing = await loadSocialById(db, idCheck.data);
    if (!existing) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Postingan media sosial tidak ditemukan.' } });
      return;
    }

    let nextStatus: MultimediaStatus = existing.status;
    let nextReason: string | null = null;
    let nextPublishedAt: string | null = existing.publishedAt;

    if (decision === 'APPROVE_PUBLISH') {
      nextStatus = 'PUBLISHED';
      nextPublishedAt = existing.publishedAt || new Date().toISOString();
    } else if (decision === 'REJECT') {
      nextStatus = 'REJECTED';
      nextReason = rejectionReason.trim();
    } else if (decision === 'ARCHIVE') {
      nextStatus = 'ARCHIVED';
    } else if (decision === 'RESTORE_DRAFT') {
      nextStatus = 'DRAFT';
    }

    await db.query(
      `UPDATE social_media_posts
       SET status = $1,
           reviewer_id = $2,
           rejection_reason = $3,
           published_at = $4,
           updated_at = NOW()
       WHERE id = $5`,
      [nextStatus, actor.id, nextReason, nextPublishedAt, existing.id]
    );

    await writeAuditLog(db, {
      actorUserId: actor.id,
      actorEmail: actor.email,
      action: `social_media.post.${decision.toLowerCase()}`,
      entityType: 'social_media_post',
      entityId: existing.id,
      status: 'SUCCESS',
      ...extractRequestMeta(req),
      metadata: { fromStatus: existing.status, toStatus: nextStatus, hasReason: Boolean(nextReason) },
    });

    res.json(await loadSocialById(db, existing.id));
  });

  router.delete('/social/:id', async (req: AuthenticatedRequest, res) => {
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: { code: 'INVALID_ID', message: 'ID postingan tidak valid.' } });
      return;
    }

    const existing = await loadSocialById(db, idCheck.data);
    if (!existing) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Postingan media sosial tidak ditemukan.' } });
      return;
    }

    const actor = req.auth!.user;
    const canDeleteAll = hasPermission(actor.permissions, 'social_media.delete_all');
    const canDeleteOwn = hasPermission(actor.permissions, 'social_media.delete_own');
    const isOwner = existing.authorId === actor.id;
    const isOwnDeletableStatus = existing.status === 'DRAFT' || existing.status === 'REJECTED';

    if (!canDeleteAll && !(canDeleteOwn && isOwner && isOwnDeletableStatus)) {
      await writeAuditLog(db, {
        actorUserId: actor.id,
        actorEmail: actor.email,
        action: 'social_media.post.delete_denied',
        entityType: 'social_media_post',
        entityId: existing.id,
        status: 'DENIED',
        ...extractRequestMeta(req),
        metadata: { ownerId: existing.authorId, currentStatus: existing.status },
      });
      res.status(403).json({
        error: {
          code: 'FORBIDDEN',
          message: isOwner && !isOwnDeletableStatus
            ? 'Kontributor hanya dapat menghapus postingan miliknya yang masih berstatus Draft atau Ditolak.'
            : 'Anda tidak memiliki izin menghapus postingan milik pengguna lain.',
        },
      });
      return;
    }

    await db.query('UPDATE social_media_posts SET deleted_at = NOW(), updated_at = NOW() WHERE id = $1', [
      existing.id,
    ]);

    await writeAuditLog(db, {
      actorUserId: actor.id,
      actorEmail: actor.email,
      action: 'social_media.post.delete',
      entityType: 'social_media_post',
      entityId: existing.id,
      status: 'SUCCESS',
      ...extractRequestMeta(req),
      metadata: { platform: existing.platform, title: existing.title },
    });

    res.json({ ok: true, id: existing.id });
  });

  return router;
}
