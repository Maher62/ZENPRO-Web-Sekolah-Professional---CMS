import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import type {
  PostCategoryItem,
  PostDetail,
  PostListItem,
  PostStatus,
  PostTranslationPayload,
  PostType,
  TranslationStatus,
} from '../../shared/cmsTypes';
import type { DbClient, DbExecutor } from '../db/client';
import {
  extractRequestMeta,
  requireAuth,
  requireCsrf,
  requirePermission,
  type AuthenticatedRequest,
} from '../middleware/auth';
import { hasPermission } from '../security/rbac';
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
    .slice(0, 140);
}

const translationInputSchema = z.object({
  title: z.string().trim().max(240),
  excerpt: z.string().trim().max(1200).default(''),
  paragraphs: z.array(z.string().trim().max(4000)).max(50).default([]),
  seoTitle: z.string().trim().max(200).default(''),
  seoDescription: z.string().trim().max(500).default(''),
  translationStatus: z.enum(['DRAFT', 'PUBLISHED']).default('DRAFT'),
});

const createPostSchema = z.object({
  postType: z.enum(['NEWS', 'ARTICLE', 'ANNOUNCEMENT']).default('NEWS'),
  slug: z.string().trim().max(180).optional(),
  categoryId: z.string().uuid().nullable().optional(),
  featuredMediaId: z.string().uuid().nullable().optional(),
  status: z.enum(['DRAFT', 'PENDING_REVIEW', 'SCHEDULED', 'PUBLISHED']).default('DRAFT'),
  scheduledAt: z.string().datetime().nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(60)).max(12).default([]),
  translations: z.object({
    id: translationInputSchema.extend({ title: z.string().trim().min(3, 'Judul Bahasa Indonesia minimal 3 karakter.').max(240) }),
    en: translationInputSchema.optional(),
  }),
});

const updatePostSchema = z.object({
  postType: z.enum(['NEWS', 'ARTICLE', 'ANNOUNCEMENT']).optional(),
  slug: z.string().trim().min(2).max(180).optional(),
  categoryId: z.string().uuid().nullable().optional(),
  featuredMediaId: z.string().uuid().nullable().optional(),
  status: z.enum(['DRAFT', 'PENDING_REVIEW', 'SCHEDULED', 'PUBLISHED', 'ARCHIVED']).optional(),
  scheduledAt: z.string().datetime().nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(60)).max(12).optional(),
  translations: z
    .object({
      id: translationInputSchema.extend({ title: z.string().trim().min(3).max(240) }),
      en: translationInputSchema.optional(),
    })
    .optional(),
});

const approvePostSchema = z.object({
  decision: z.enum(['APPROVED', 'REJECTED', 'CHANGES_REQUESTED']),
  notes: z.string().trim().max(1000).optional(),
  publishNow: z.boolean().optional(),
  scheduledAt: z.string().datetime().nullable().optional(),
  publishEnTranslation: z.boolean().optional(),
});

const createCategorySchema = z.object({
  slug: z.string().trim().max(120).optional(),
  nameId: z.string().trim().min(2).max(120),
  nameEn: z.string().trim().min(2).max(120),
});

function parseParagraphs(raw: unknown): string[] {
  const parsed = typeof raw === 'string' ? (JSON.parse(raw) as Record<string, unknown>) : (raw as Record<string, unknown>);
  if (parsed && Array.isArray(parsed.paragraphs)) {
    return parsed.paragraphs.map((p) => String(p));
  }
  return [];
}

async function loadPostDetail(db: DbExecutor, postId: string): Promise<PostDetail | null> {
  const postRes = await db.query<{
    id: string;
    post_type: string;
    slug: string;
    status: string;
    category_id: string | null;
    featured_media_id: string | null;
    featured_media_vis: string | null;
    author_email: string | null;
    scheduled_at: Date | string | null;
    published_at: Date | string | null;
    updated_at: Date | string;
    cat_name_id: string | null;
    cat_name_en: string | null;
  }>(
    `SELECT p.id, p.post_type, p.slug, p.status, p.category_id, p.featured_media_id,
            m.visibility AS featured_media_vis,
            u.email AS author_email,
            p.scheduled_at, p.published_at, p.updated_at,
            ct_id.name AS cat_name_id,
            ct_en.name AS cat_name_en
     FROM posts p
     LEFT JOIN users u ON u.id = p.author_id
     LEFT JOIN media_assets m ON m.id = p.featured_media_id AND m.deleted_at IS NULL
     LEFT JOIN post_category_translations ct_id ON ct_id.category_id = p.category_id AND ct_id.locale = 'id'
     LEFT JOIN post_category_translations ct_en ON ct_en.category_id = p.category_id AND ct_en.locale = 'en'
     WHERE p.id = $1 AND p.deleted_at IS NULL`,
    [postId]
  );

  if (postRes.rows.length === 0) return null;
  const p = postRes.rows[0];

  const transRes = await db.query<{
    locale: string;
    title: string;
    excerpt: string | null;
    body_rich_text: unknown;
    seo_title: string | null;
    seo_description: string | null;
    translation_status: string;
  }>(
    `SELECT locale, title, excerpt, body_rich_text, seo_title, seo_description, translation_status
     FROM post_translations
     WHERE post_id = $1`,
    [postId]
  );

  const idRow = transRes.rows.find((r) => r.locale === 'id');
  const enRow = transRes.rows.find((r) => r.locale === 'en');

  const idTrans: PostTranslationPayload = {
    locale: 'id',
    title: idRow?.title || '',
    excerpt: idRow?.excerpt || '',
    paragraphs: idRow ? parseParagraphs(idRow.body_rich_text) : [],
    seoTitle: idRow?.seo_title || '',
    seoDescription: idRow?.seo_description || '',
    translationStatus: idRow?.translation_status === 'PUBLISHED' ? 'PUBLISHED' : 'DRAFT',
  };
  const enTrans: PostTranslationPayload = {
    locale: 'en',
    title: enRow?.title || '',
    excerpt: enRow?.excerpt || '',
    paragraphs: enRow ? parseParagraphs(enRow.body_rich_text) : [],
    seoTitle: enRow?.seo_title || '',
    seoDescription: enRow?.seo_description || '',
    translationStatus: enRow?.translation_status === 'PUBLISHED' ? 'PUBLISHED' : 'DRAFT',
  };

  const tagsRes = await db.query<{ name: string }>(
    `SELECT t.name
     FROM post_tag_links l
     JOIN post_tags t ON t.id = l.tag_id
     WHERE l.post_id = $1
     ORDER BY t.name ASC`,
    [postId]
  );

  const approvalsRes = await db.query<{
    id: string;
    decision: string;
    notes: string | null;
    reviewer_email: string | null;
    created_at: Date | string;
  }>(
    `SELECT a.id, a.decision, a.notes, u.email AS reviewer_email, a.created_at
     FROM post_approvals a
     LEFT JOIN users u ON u.id = a.reviewer_id
     WHERE a.post_id = $1
     ORDER BY a.created_at DESC`,
    [postId]
  );

  const transStatusId: TranslationStatus = idRow
    ? idRow.translation_status === 'PUBLISHED'
      ? 'PUBLISHED'
      : 'DRAFT'
    : 'MISSING';
  const transStatusEn: TranslationStatus =
    enRow && enRow.title.trim().length > 0
      ? enRow.translation_status === 'PUBLISHED'
        ? 'PUBLISHED'
        : 'DRAFT'
      : 'MISSING';

  return {
    id: p.id,
    postType: p.post_type as PostType,
    slug: p.slug,
    status: p.status as PostStatus,
    categoryId: p.category_id,
    categoryNameId: p.cat_name_id,
    categoryNameEn: p.cat_name_en,
    featuredMediaId: p.featured_media_id,
    featuredImageUrl:
      p.featured_media_id && p.featured_media_vis === 'PUBLIC'
        ? getPublicMediaUrl(p.featured_media_id, 'PUBLIC')
        : null,
    authorEmail: p.author_email,
    titleId: idTrans.title,
    titleEn: enTrans.title,
    translationStatusId: transStatusId,
    translationStatusEn: transStatusEn,
    tags: tagsRes.rows.map((t) => t.name),
    scheduledAt: p.scheduled_at ? new Date(p.scheduled_at).toISOString() : null,
    publishedAt: p.published_at ? new Date(p.published_at).toISOString() : null,
    updatedAt: new Date(p.updated_at).toISOString(),
    translations: { id: idTrans, en: enTrans },
    approvals: approvalsRes.rows.map((a) => ({
      id: a.id,
      decision: a.decision,
      notes: a.notes,
      reviewerEmail: a.reviewer_email,
      createdAt: new Date(a.created_at).toISOString(),
    })),
  };
}

async function syncPostTags(tx: DbExecutor, postId: string, tags: string[]): Promise<void> {
  await tx.query('DELETE FROM post_tag_links WHERE post_id = $1', [postId]);
  const seen = new Set<string>();
  for (const rawTag of tags) {
    const cleanName = rawTag.trim();
    const tagSlug = slugify(cleanName);
    if (!tagSlug || seen.has(tagSlug)) continue;
    seen.add(tagSlug);

    const existing = await tx.query<{ id: string }>('SELECT id FROM post_tags WHERE slug = $1', [tagSlug]);
    let tagId: string;
    if (existing.rows.length > 0) {
      tagId = existing.rows[0].id;
    } else {
      tagId = crypto.randomUUID();
      await tx.query('INSERT INTO post_tags (id, slug, name) VALUES ($1, $2, $3)', [tagId, tagSlug, cleanName]);
    }
    await tx.query(
      'INSERT INTO post_tag_links (post_id, tag_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [postId, tagId]
    );
  }
}

export function createAdminPostsRouter(db: DbClient): Router {
  const router = Router();
  router.use(requireAuth(db));
  router.use(requireCsrf(db));

  router.get('/categories', requirePermission(db, 'posts.read'), async (_req, res) => {
    try {
      const rows = await db.query<{ id: string; slug: string; name_id: string | null; name_en: string | null }>(
        `SELECT c.id, c.slug, ti.name AS name_id, te.name AS name_en
         FROM post_categories c
         LEFT JOIN post_category_translations ti ON ti.category_id = c.id AND ti.locale = 'id'
         LEFT JOIN post_category_translations te ON te.category_id = c.id AND te.locale = 'en'
         ORDER BY ti.name ASC NULLS LAST`
      );
      const items: PostCategoryItem[] = rows.rows.map((r) => ({
        id: r.id,
        slug: r.slug,
        nameId: r.name_id || r.slug,
        nameEn: r.name_en || r.name_id || r.slug,
      }));
      res.json({ items });
    } catch (error) {
      console.error('[ZENPRO POSTS] Failed to load categories:', error);
      res.status(500).json({ error: { code: 'CATEGORIES_ERROR', message: 'Failed to load post categories.' } });
    }
  });

  router.post('/categories', requirePermission(db, 'posts.update'), async (req: AuthenticatedRequest, res) => {
    const parsed = createCategorySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid category data.' },
      });
      return;
    }

    try {
      const slug = slugify(parsed.data.slug || parsed.data.nameId);
      if (!slug) {
        res.status(400).json({ error: { code: 'INVALID_SLUG', message: 'Valid category slug is required.' } });
        return;
      }

      const id = crypto.randomUUID();
      await db.transaction(async (tx) => {
        await tx.query('INSERT INTO post_categories (id, slug) VALUES ($1, $2)', [id, slug]);
        await tx.query(
          `INSERT INTO post_category_translations (id, category_id, locale, name) VALUES ($1, $2, 'id', $3)`,
          [crypto.randomUUID(), id, parsed.data.nameId]
        );
        await tx.query(
          `INSERT INTO post_category_translations (id, category_id, locale, name) VALUES ($1, $2, 'en', $3)`,
          [crypto.randomUUID(), id, parsed.data.nameEn]
        );
        await writeAuditLog(tx, {
          actorUserId: req.auth!.user.id,
          actorEmail: req.auth!.user.email,
          action: 'posts.category.create',
          entityType: 'post_category',
          entityId: id,
          status: 'SUCCESS',
          ...extractRequestMeta(req),
          metadata: { slug, nameId: parsed.data.nameId },
        });
      });

      res.status(201).json({
        item: { id, slug, nameId: parsed.data.nameId, nameEn: parsed.data.nameEn },
      });
    } catch (error: unknown) {
      if ((error as { code?: string })?.code === '23505') {
        res.status(409).json({ error: { code: 'SLUG_EXISTS', message: 'Category slug already exists.' } });
        return;
      }
      console.error('[ZENPRO POSTS] Create category error:', error);
      res.status(500).json({ error: { code: 'CATEGORY_CREATE_ERROR', message: 'Failed to create category.' } });
    }
  });

  router.get('/', requirePermission(db, 'posts.read'), async (req, res) => {
    try {
      const status = typeof req.query.status === 'string' ? req.query.status.trim().toUpperCase() : '';
      const postType = typeof req.query.postType === 'string' ? req.query.postType.trim().toUpperCase() : '';
      const categoryId = typeof req.query.categoryId === 'string' ? req.query.categoryId.trim() : '';
      const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

      const where: string[] = ['p.deleted_at IS NULL'];
      const params: unknown[] = [];

      if (status) {
        params.push(status);
        where.push(`p.status = $${params.length}`);
      }
      if (postType) {
        params.push(postType);
        where.push(`p.post_type = $${params.length}`);
      }
      if (categoryId) {
        params.push(categoryId);
        where.push(`p.category_id = $${params.length}`);
      }
      if (search) {
        params.push(`%${search}%`);
        const idx = params.length;
        where.push(
          `(p.slug ILIKE $${idx} OR COALESCE(ti.title, '') ILIKE $${idx} OR COALESCE(te.title, '') ILIKE $${idx})`
        );
      }

      const rows = await db.query<{
        id: string;
        post_type: string;
        slug: string;
        status: string;
        category_id: string | null;
        cat_name_id: string | null;
        cat_name_en: string | null;
        featured_media_id: string | null;
        featured_media_vis: string | null;
        author_email: string | null;
        title_id: string | null;
        title_en: string | null;
        trans_status_id: string | null;
        trans_status_en: string | null;
        scheduled_at: Date | string | null;
        published_at: Date | string | null;
        updated_at: Date | string;
      }>(
        `SELECT p.id, p.post_type, p.slug, p.status, p.category_id,
                ct_id.name AS cat_name_id, ct_en.name AS cat_name_en,
                p.featured_media_id, m.visibility AS featured_media_vis,
                u.email AS author_email,
                ti.title AS title_id, ti.translation_status AS trans_status_id,
                te.title AS title_en, te.translation_status AS trans_status_en,
                p.scheduled_at, p.published_at, p.updated_at
         FROM posts p
         LEFT JOIN users u ON u.id = p.author_id
         LEFT JOIN media_assets m ON m.id = p.featured_media_id AND m.deleted_at IS NULL
         LEFT JOIN post_category_translations ct_id ON ct_id.category_id = p.category_id AND ct_id.locale = 'id'
         LEFT JOIN post_category_translations ct_en ON ct_en.category_id = p.category_id AND ct_en.locale = 'en'
         LEFT JOIN post_translations ti ON ti.post_id = p.id AND ti.locale = 'id'
         LEFT JOIN post_translations te ON te.post_id = p.id AND te.locale = 'en'
         WHERE ${where.join(' AND ')}
         ORDER BY p.updated_at DESC
         LIMIT 200`,
        params
      );

      const postIds = rows.rows.map((r) => r.id);
      const tagMap = new Map<string, string[]>();
      if (postIds.length > 0) {
        const tagRows = await db.query<{ post_id: string; name: string }>(
          `SELECT l.post_id, t.name
           FROM post_tag_links l
           JOIN post_tags t ON t.id = l.tag_id
           WHERE l.post_id = ANY($1::uuid[])
           ORDER BY t.name ASC`,
          [postIds]
        );
        for (const tr of tagRows.rows) {
          const list = tagMap.get(tr.post_id) || [];
          list.push(tr.name);
          tagMap.set(tr.post_id, list);
        }
      }

      const items: PostListItem[] = rows.rows.map((r) => ({
        id: r.id,
        postType: r.post_type as PostType,
        slug: r.slug,
        status: r.status as PostStatus,
        categoryId: r.category_id,
        categoryNameId: r.cat_name_id,
        categoryNameEn: r.cat_name_en,
        featuredMediaId: r.featured_media_id,
        featuredImageUrl:
          r.featured_media_id && r.featured_media_vis === 'PUBLIC'
            ? getPublicMediaUrl(r.featured_media_id, 'PUBLIC')
            : null,
        authorEmail: r.author_email,
        titleId: r.title_id || '',
        titleEn: r.title_en || '',
        translationStatusId: r.title_id
          ? r.trans_status_id === 'PUBLISHED'
            ? 'PUBLISHED'
            : 'DRAFT'
          : 'MISSING',
        translationStatusEn:
          r.title_en && r.title_en.trim().length > 0
            ? r.trans_status_en === 'PUBLISHED'
              ? 'PUBLISHED'
              : 'DRAFT'
            : 'MISSING',
        tags: tagMap.get(r.id) || [],
        scheduledAt: r.scheduled_at ? new Date(r.scheduled_at).toISOString() : null,
        publishedAt: r.published_at ? new Date(r.published_at).toISOString() : null,
        updatedAt: new Date(r.updated_at).toISOString(),
      }));

      res.json({ items });
    } catch (error) {
      console.error('[ZENPRO POSTS] List error:', error);
      res.status(500).json({ error: { code: 'POSTS_LIST_ERROR', message: 'Failed to list posts.' } });
    }
  });

  router.get('/:id', requirePermission(db, 'posts.read'), async (req, res) => {
    try {
      const detail = await loadPostDetail(db, String(req.params.id));
      if (!detail) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Post not found.' } });
        return;
      }
      res.json({ item: detail });
    } catch (error) {
      console.error('[ZENPRO POSTS] Detail error:', error);
      res.status(500).json({ error: { code: 'POST_DETAIL_ERROR', message: 'Failed to load post detail.' } });
    }
  });

  router.post('/', requirePermission(db, 'posts.create'), async (req: AuthenticatedRequest, res) => {
    const parsed = createPostSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid post payload.' },
      });
      return;
    }

    const canPublish = hasPermission(req.auth!.user.permissions, 'posts.publish');
    if ((parsed.data.status === 'PUBLISHED' || parsed.data.status === 'SCHEDULED') && !canPublish) {
      await writeAuditLog(db, {
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        action: 'authz.permission_denied',
        entityType: 'permission',
        entityId: 'posts.publish',
        status: 'DENIED',
        ...extractRequestMeta(req),
        metadata: { attemptedStatus: parsed.data.status },
      });
      res.status(403).json({
        error: {
          code: 'FORBIDDEN',
          message: 'Contributors cannot publish directly. Save as DRAFT or submit for Editor review.',
        },
      });
      return;
    }

    try {
      const baseSlug = slugify(parsed.data.slug || parsed.data.translations.id.title);
      if (!baseSlug) {
        res.status(400).json({ error: { code: 'INVALID_SLUG', message: 'Unable to derive a valid URL slug.' } });
        return;
      }

      const postId = crypto.randomUUID();
      const publishedAt = parsed.data.status === 'PUBLISHED' ? new Date().toISOString() : null;
      const scheduledAt = parsed.data.status === 'SCHEDULED' ? parsed.data.scheduledAt ?? null : null;

      await db.transaction(async (tx) => {
        await tx.query(
          `INSERT INTO posts (
            id, post_type, slug, category_id, author_id, featured_media_id,
            status, scheduled_at, published_at
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [
            postId,
            parsed.data.postType,
            baseSlug,
            parsed.data.categoryId ?? null,
            req.auth!.user.id,
            parsed.data.featuredMediaId ?? null,
            parsed.data.status,
            scheduledAt,
            publishedAt,
          ]
        );

        const idTrans = parsed.data.translations.id;
        const idTransStatus =
          parsed.data.status === 'PUBLISHED' && canPublish ? 'PUBLISHED' : idTrans.translationStatus;
        await tx.query(
          `INSERT INTO post_translations (
            id, post_id, locale, title, excerpt, body_rich_text,
            seo_title, seo_description, translation_status
          ) VALUES ($1, $2, 'id', $3, $4, $5::jsonb, $6, $7, $8)`,
          [
            crypto.randomUUID(),
            postId,
            idTrans.title,
            idTrans.excerpt || null,
            JSON.stringify({ paragraphs: idTrans.paragraphs }),
            idTrans.seoTitle || null,
            idTrans.seoDescription || null,
            idTransStatus,
          ]
        );

        const enTrans = parsed.data.translations.en;
        if (enTrans && (enTrans.title.trim().length > 0 || enTrans.paragraphs.length > 0)) {
          const enStatus = canPublish ? enTrans.translationStatus : 'DRAFT';
          await tx.query(
            `INSERT INTO post_translations (
              id, post_id, locale, title, excerpt, body_rich_text,
              seo_title, seo_description, translation_status
            ) VALUES ($1, $2, 'en', $3, $4, $5::jsonb, $6, $7, $8)`,
            [
              crypto.randomUUID(),
              postId,
              enTrans.title,
              enTrans.excerpt || null,
              JSON.stringify({ paragraphs: enTrans.paragraphs }),
              enTrans.seoTitle || null,
              enTrans.seoDescription || null,
              enStatus,
            ]
          );
        }

        await syncPostTags(tx, postId, parsed.data.tags);

        await tx.query(
          `INSERT INTO post_revisions (id, post_id, version_number, snapshot_json, created_by_user_id)
           VALUES ($1, $2, 1, $3::jsonb, $4)`,
          [crypto.randomUUID(), postId, JSON.stringify(parsed.data), req.auth!.user.id]
        );

        await writeAuditLog(tx, {
          actorUserId: req.auth!.user.id,
          actorEmail: req.auth!.user.email,
          action: 'posts.create',
          entityType: 'post',
          entityId: postId,
          status: 'SUCCESS',
          ...extractRequestMeta(req),
          metadata: { slug: baseSlug, postType: parsed.data.postType, status: parsed.data.status },
        });
      });

      const detail = await loadPostDetail(db, postId);
      res.status(201).json({ item: detail });
    } catch (error: unknown) {
      if ((error as { code?: string })?.code === '23505') {
        res.status(409).json({ error: { code: 'SLUG_EXISTS', message: 'A post with this URL slug already exists.' } });
        return;
      }
      console.error('[ZENPRO POSTS] Create error:', error);
      res.status(500).json({ error: { code: 'POST_CREATE_ERROR', message: 'Failed to create post.' } });
    }
  });

  router.patch('/:id', async (req: AuthenticatedRequest, res) => {
    const parsed = updatePostSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid post update.' },
      });
      return;
    }

    try {
      const postId = String(req.params.id);
      const existingRes = await db.query<{
        id: string;
        author_id: string | null;
        status: string;
        post_type: string;
        slug: string;
        category_id: string | null;
        featured_media_id: string | null;
        published_at: Date | string | null;
        scheduled_at: Date | string | null;
      }>(
        `SELECT id, author_id, status, post_type, slug, category_id, featured_media_id, published_at, scheduled_at
         FROM posts WHERE id = $1 AND deleted_at IS NULL`,
        [postId]
      );
      if (existingRes.rows.length === 0) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Post not found.' } });
        return;
      }

      const existing = existingRes.rows[0];
      const canUpdateAny = hasPermission(req.auth!.user.permissions, 'posts.update');
      const isOwnDraft =
        hasPermission(req.auth!.user.permissions, 'posts.create') &&
        existing.author_id === req.auth!.user.id &&
        existing.status === 'DRAFT';

      if (!canUpdateAny && !isOwnDraft) {
        res.status(403).json({
          error: { code: 'FORBIDDEN', message: 'You do not have permission to edit this post.' },
        });
        return;
      }

      const canPublish = hasPermission(req.auth!.user.permissions, 'posts.publish');
      if (
        (parsed.data.status === 'PUBLISHED' || parsed.data.status === 'SCHEDULED') &&
        !canPublish
      ) {
        res.status(403).json({
          error: { code: 'FORBIDDEN', message: 'Permission posts.publish is required to publish or schedule posts.' },
        });
        return;
      }

      const nextStatus = parsed.data.status ?? existing.status;
      const nextPublishedAt =
        nextStatus === 'PUBLISHED'
          ? existing.published_at
            ? new Date(existing.published_at).toISOString()
            : new Date().toISOString()
          : existing.published_at
            ? new Date(existing.published_at).toISOString()
            : null;
      const nextScheduledAt =
        parsed.data.scheduledAt !== undefined
          ? parsed.data.scheduledAt
          : existing.scheduled_at
            ? new Date(existing.scheduled_at).toISOString()
            : null;

      await db.transaction(async (tx) => {
        await tx.query(
          `UPDATE posts
           SET post_type = $1,
               slug = $2,
               category_id = $3,
               featured_media_id = $4,
               status = $5,
               scheduled_at = $6,
               published_at = $7,
               updated_at = NOW()
           WHERE id = $8`,
          [
            parsed.data.postType ?? existing.post_type,
            parsed.data.slug ? slugify(parsed.data.slug) : existing.slug,
            parsed.data.categoryId !== undefined ? parsed.data.categoryId : existing.category_id,
            parsed.data.featuredMediaId !== undefined ? parsed.data.featuredMediaId : existing.featured_media_id,
            nextStatus,
            nextScheduledAt,
            nextPublishedAt,
            postId,
          ]
        );

        if (parsed.data.translations) {
          const idT = parsed.data.translations.id;
          const idStatus = nextStatus === 'PUBLISHED' && canPublish ? 'PUBLISHED' : idT.translationStatus;
          await tx.query(
            `INSERT INTO post_translations (
              id, post_id, locale, title, excerpt, body_rich_text,
              seo_title, seo_description, translation_status, updated_at
            ) VALUES ($1, $2, 'id', $3, $4, $5::jsonb, $6, $7, $8, NOW())
            ON CONFLICT (post_id, locale) DO UPDATE SET
              title = EXCLUDED.title,
              excerpt = EXCLUDED.excerpt,
              body_rich_text = EXCLUDED.body_rich_text,
              seo_title = EXCLUDED.seo_title,
              seo_description = EXCLUDED.seo_description,
              translation_status = EXCLUDED.translation_status,
              updated_at = NOW()`,
            [
              crypto.randomUUID(),
              postId,
              idT.title,
              idT.excerpt || null,
              JSON.stringify({ paragraphs: idT.paragraphs }),
              idT.seoTitle || null,
              idT.seoDescription || null,
              idStatus,
            ]
          );

          const enT = parsed.data.translations.en;
          if (enT) {
            const enStatus = canPublish ? enT.translationStatus : 'DRAFT';
            await tx.query(
              `INSERT INTO post_translations (
                id, post_id, locale, title, excerpt, body_rich_text,
                seo_title, seo_description, translation_status, updated_at
              ) VALUES ($1, $2, 'en', $3, $4, $5::jsonb, $6, $7, $8, NOW())
              ON CONFLICT (post_id, locale) DO UPDATE SET
                title = EXCLUDED.title,
                excerpt = EXCLUDED.excerpt,
                body_rich_text = EXCLUDED.body_rich_text,
                seo_title = EXCLUDED.seo_title,
                seo_description = EXCLUDED.seo_description,
                translation_status = EXCLUDED.translation_status,
                updated_at = NOW()`,
              [
                crypto.randomUUID(),
                postId,
                enT.title,
                enT.excerpt || null,
                JSON.stringify({ paragraphs: enT.paragraphs }),
                enT.seoTitle || null,
                enT.seoDescription || null,
                enStatus,
              ]
            );
          }
        }

        if (parsed.data.tags) {
          await syncPostTags(tx, postId, parsed.data.tags);
        }

        const verRes = await tx.query<{ max_ver: number | null }>(
          'SELECT MAX(version_number) AS max_ver FROM post_revisions WHERE post_id = $1',
          [postId]
        );
        const nextVer = (verRes.rows[0]?.max_ver ?? 0) + 1;
        await tx.query(
          `INSERT INTO post_revisions (id, post_id, version_number, snapshot_json, created_by_user_id)
           VALUES ($1, $2, $3, $4::jsonb, $5)`,
          [crypto.randomUUID(), postId, nextVer, JSON.stringify(parsed.data), req.auth!.user.id]
        );

        await writeAuditLog(tx, {
          actorUserId: req.auth!.user.id,
          actorEmail: req.auth!.user.email,
          action: 'posts.update',
          entityType: 'post',
          entityId: postId,
          status: 'SUCCESS',
          ...extractRequestMeta(req),
          metadata: { status: nextStatus, version: nextVer },
        });
      });

      const detail = await loadPostDetail(db, postId);
      res.json({ item: detail });
    } catch (error: unknown) {
      if ((error as { code?: string })?.code === '23505') {
        res.status(409).json({ error: { code: 'SLUG_EXISTS', message: 'Post slug already exists.' } });
        return;
      }
      console.error('[ZENPRO POSTS] Update error:', error);
      res.status(500).json({ error: { code: 'POST_UPDATE_ERROR', message: 'Failed to update post.' } });
    }
  });

  router.post('/:id/submit-review', requirePermission(db, 'posts.create'), async (req: AuthenticatedRequest, res) => {
    try {
      const postId = String(req.params.id);
      const found = await db.query<{ id: string; status: string }>(
        'SELECT id, status FROM posts WHERE id = $1 AND deleted_at IS NULL',
        [postId]
      );
      if (found.rows.length === 0) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Post not found.' } });
        return;
      }

      await db.transaction(async (tx) => {
        await tx.query(
          `UPDATE posts SET status = 'PENDING_REVIEW', updated_at = NOW() WHERE id = $1`,
          [postId]
        );
        await writeAuditLog(tx, {
          actorUserId: req.auth!.user.id,
          actorEmail: req.auth!.user.email,
          action: 'posts.submit_review',
          entityType: 'post',
          entityId: postId,
          status: 'SUCCESS',
          ...extractRequestMeta(req),
        });
      });

      const detail = await loadPostDetail(db, postId);
      res.json({ item: detail });
    } catch (error) {
      console.error('[ZENPRO POSTS] Submit review error:', error);
      res.status(500).json({ error: { code: 'SUBMIT_REVIEW_ERROR', message: 'Failed to submit post for review.' } });
    }
  });

  router.post('/:id/approve', requirePermission(db, 'posts.publish'), async (req: AuthenticatedRequest, res) => {
    const parsed = approvePostSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid approval decision.' },
      });
      return;
    }

    try {
      const postId = String(req.params.id);
      const found = await db.query<{ id: string }>(
        'SELECT id FROM posts WHERE id = $1 AND deleted_at IS NULL',
        [postId]
      );
      if (found.rows.length === 0) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Post not found.' } });
        return;
      }

      await db.transaction(async (tx) => {
        await tx.query(
          `INSERT INTO post_approvals (id, post_id, reviewer_id, decision, notes)
           VALUES ($1, $2, $3, $4, $5)`,
          [crypto.randomUUID(), postId, req.auth!.user.id, parsed.data.decision, parsed.data.notes || null]
        );

        let nextStatus: PostStatus = 'DRAFT';
        let publishedAt: string | null = null;
        let scheduledAt: string | null = null;

        if (parsed.data.decision === 'APPROVED') {
          if (parsed.data.scheduledAt && parsed.data.publishNow === false) {
            nextStatus = 'SCHEDULED';
            scheduledAt = parsed.data.scheduledAt;
          } else {
            nextStatus = 'PUBLISHED';
            publishedAt = new Date().toISOString();
          }

          await tx.query(
            `UPDATE post_translations SET translation_status = 'PUBLISHED', updated_at = NOW()
             WHERE post_id = $1 AND locale = 'id'`,
            [postId]
          );
          if (parsed.data.publishEnTranslation) {
            await tx.query(
              `UPDATE post_translations SET translation_status = 'PUBLISHED', updated_at = NOW()
               WHERE post_id = $1 AND locale = 'en' AND LENGTH(TRIM(title)) > 0`,
              [postId]
            );
          }
        }

        await tx.query(
          `UPDATE posts
           SET status = $1,
               published_at = COALESCE($2::timestamptz, published_at),
               scheduled_at = $3::timestamptz,
               updated_at = NOW()
           WHERE id = $4`,
          [nextStatus, publishedAt, scheduledAt, postId]
        );

        await writeAuditLog(tx, {
          actorUserId: req.auth!.user.id,
          actorEmail: req.auth!.user.email,
          action: `posts.approval.${parsed.data.decision.toLowerCase()}`,
          entityType: 'post',
          entityId: postId,
          status: 'SUCCESS',
          ...extractRequestMeta(req),
          metadata: { decision: parsed.data.decision, nextStatus },
        });
      });

      const detail = await loadPostDetail(db, postId);
      res.json({ item: detail });
    } catch (error) {
      console.error('[ZENPRO POSTS] Approval error:', error);
      res.status(500).json({ error: { code: 'POST_APPROVE_ERROR', message: 'Failed to process approval.' } });
    }
  });

  router.delete('/:id', requirePermission(db, 'posts.delete'), async (req: AuthenticatedRequest, res) => {
    try {
      const postId = String(req.params.id);
      const resUpdate = await db.query(
        `UPDATE posts SET status = 'ARCHIVED', deleted_at = NOW(), updated_at = NOW()
         WHERE id = $1 AND deleted_at IS NULL`,
        [postId]
      );
      if (resUpdate.rowCount === 0) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Post not found.' } });
        return;
      }

      await writeAuditLog(db, {
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        action: 'posts.delete',
        entityType: 'post',
        entityId: postId,
        status: 'SUCCESS',
        ...extractRequestMeta(req),
      });

      res.json({ ok: true });
    } catch (error) {
      console.error('[ZENPRO POSTS] Delete error:', error);
      res.status(500).json({ error: { code: 'POST_DELETE_ERROR', message: 'Failed to delete post.' } });
    }
  });

  return router;
}
