import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import {
  builderSectionsArraySchema,
  instantiateTemplateBlocks,
  type BuilderBlock,
} from '../../shared/builderSchema';
import type {
  PageRevisionItem,
  SitePageDetail,
  SitePageItem,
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
import { writeAuditLog } from '../services/auditService';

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

const createPageSchema = z.object({
  slug: z.string().trim().min(2).max(160).optional(),
  templateCode: z.enum(['SCHOOL_HOMEPAGE', 'SCHOOL_PROFILE', 'PPDB_LANDING', 'BLANK']).default('BLANK'),
  isHomepage: z.boolean().default(false),
  titleId: z.string().trim().min(2, 'Judul halaman Bahasa Indonesia wajib diisi.').max(200),
  titleEn: z.string().trim().max(200).default(''),
  seoTitleId: z.string().trim().max(200).default(''),
  seoDescriptionId: z.string().trim().max(500).default(''),
  seoTitleEn: z.string().trim().max(200).default(''),
  seoDescriptionEn: z.string().trim().max(500).default(''),
});

const saveBuilderSchema = z.object({
  slug: z.string().trim().min(2).max(160).optional(),
  templateCode: z.string().trim().min(2).max(64).optional(),
  isHomepage: z.boolean().optional(),
  titleId: z.string().trim().min(2).max(200),
  titleEn: z.string().trim().max(200).default(''),
  seoTitleId: z.string().trim().max(200).default(''),
  seoDescriptionId: z.string().trim().max(500).default(''),
  seoTitleEn: z.string().trim().max(200).default(''),
  seoDescriptionEn: z.string().trim().max(500).default(''),
  translationStatusEn: z.enum(['DRAFT', 'PUBLISHED']).optional(),
  note: z.string().trim().max(240).optional(),
  sections: builderSectionsArraySchema,
});

function parsePropsJson(raw: unknown): Record<string, unknown> {
  if (typeof raw === 'string') {
    return JSON.parse(raw) as Record<string, unknown>;
  }
  return (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
}

async function loadPageDetail(db: DbExecutor, pageId: string): Promise<SitePageDetail | null> {
  const pageRes = await db.query<{
    id: string;
    slug: string;
    template_code: string;
    status: string;
    is_homepage: boolean;
    published_at: Date | string | null;
    updated_at: Date | string;
  }>(
    `SELECT id, slug, template_code, status, is_homepage, published_at, updated_at
     FROM site_pages
     WHERE id = $1 AND deleted_at IS NULL`,
    [pageId]
  );
  if (pageRes.rows.length === 0) return null;
  const p = pageRes.rows[0];

  const transRes = await db.query<{
    locale: string;
    title: string;
    seo_title: string | null;
    seo_description: string | null;
    translation_status: string;
  }>(
    `SELECT locale, title, seo_title, seo_description, translation_status
     FROM site_page_translations
     WHERE page_id = $1`,
    [pageId]
  );
  const idT = transRes.rows.find((r) => r.locale === 'id');
  const enT = transRes.rows.find((r) => r.locale === 'en');

  const secRes = await db.query<{
    id: string;
    block_type: string;
    sort_order: number;
    is_visible: boolean;
    props_json: unknown;
  }>(
    `SELECT id, block_type, sort_order, is_visible, props_json
     FROM page_sections
     WHERE page_id = $1
     ORDER BY sort_order ASC`,
    [pageId]
  );

  const sections: BuilderBlock[] = secRes.rows.map((s) => ({
    id: s.id,
    blockType: s.block_type as BuilderBlock['blockType'],
    isVisible: s.is_visible,
    props: parsePropsJson(s.props_json),
  }));

  const transStatusId: TranslationStatus = idT
    ? idT.translation_status === 'PUBLISHED'
      ? 'PUBLISHED'
      : 'DRAFT'
    : 'MISSING';
  const transStatusEn: TranslationStatus =
    enT && enT.title.trim().length > 0
      ? enT.translation_status === 'PUBLISHED'
        ? 'PUBLISHED'
        : 'DRAFT'
      : 'MISSING';

  return {
    id: p.id,
    slug: p.slug,
    templateCode: p.template_code,
    status: p.status === 'PUBLISHED' ? 'PUBLISHED' : 'DRAFT',
    isHomepage: p.is_homepage,
    titleId: idT?.title || p.slug,
    titleEn: enT?.title || '',
    translationStatusId: transStatusId,
    translationStatusEn: transStatusEn,
    sectionsCount: sections.length,
    publishedAt: p.published_at ? new Date(p.published_at).toISOString() : null,
    updatedAt: new Date(p.updated_at).toISOString(),
    seoTitleId: idT?.seo_title || '',
    seoDescriptionId: idT?.seo_description || '',
    seoTitleEn: enT?.seo_title || '',
    seoDescriptionEn: enT?.seo_description || '',
    sections,
  };
}

async function replacePageSections(tx: DbExecutor, pageId: string, sections: BuilderBlock[]): Promise<void> {
  await tx.query('DELETE FROM page_sections WHERE page_id = $1', [pageId]);
  for (let i = 0; i < sections.length; i++) {
    const sec = sections[i];
    // Ensure valid UUID for DB PK while preserving client block ID if already UUID
    const sectionUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(sec.id)
      ? sec.id
      : crypto.randomUUID();
    await tx.query(
      `INSERT INTO page_sections (id, page_id, block_type, sort_order, is_visible, props_json)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
      [sectionUuid, pageId, sec.blockType, i, sec.isVisible, JSON.stringify(sec.props)]
    );
  }
}

async function appendPageRevision(
  tx: DbExecutor,
  pageId: string,
  userId: string,
  snapshot: Record<string, unknown>,
  note: string
): Promise<number> {
  const maxRes = await tx.query<{ max_ver: number | null }>(
    'SELECT MAX(version_number) AS max_ver FROM page_revisions WHERE page_id = $1',
    [pageId]
  );
  const nextVer = (maxRes.rows[0]?.max_ver ?? 0) + 1;
  await tx.query(
    `INSERT INTO page_revisions (id, page_id, version_number, snapshot_json, created_by_user_id, note)
     VALUES ($1, $2, $3, $4::jsonb, $5, $6)`,
    [crypto.randomUUID(), pageId, nextVer, JSON.stringify(snapshot), userId, note.slice(0, 250)]
  );
  return nextVer;
}

export function createAdminPagesRouter(db: DbClient): Router {
  const router = Router();
  router.use(requireAuth(db));
  router.use(requireCsrf(db));

  router.get('/', requirePermission(db, 'pages.read'), async (_req, res) => {
    try {
      const rows = await db.query<{
        id: string;
        slug: string;
        template_code: string;
        status: string;
        is_homepage: boolean;
        published_at: Date | string | null;
        updated_at: Date | string;
        title_id: string | null;
        title_en: string | null;
        trans_status_id: string | null;
        trans_status_en: string | null;
        sections_count: string;
      }>(
        `SELECT p.id, p.slug, p.template_code, p.status, p.is_homepage, p.published_at, p.updated_at,
                ti.title AS title_id, ti.translation_status AS trans_status_id,
                te.title AS title_en, te.translation_status AS trans_status_en,
                (SELECT COUNT(*)::text FROM page_sections s WHERE s.page_id = p.id) AS sections_count
         FROM site_pages p
         LEFT JOIN site_page_translations ti ON ti.page_id = p.id AND ti.locale = 'id'
         LEFT JOIN site_page_translations te ON te.page_id = p.id AND te.locale = 'en'
         WHERE p.deleted_at IS NULL
         ORDER BY p.is_homepage DESC, p.updated_at DESC`
      );

      const items: SitePageItem[] = rows.rows.map((r) => ({
        id: r.id,
        slug: r.slug,
        templateCode: r.template_code,
        status: r.status === 'PUBLISHED' ? 'PUBLISHED' : 'DRAFT',
        isHomepage: r.is_homepage,
        titleId: r.title_id || r.slug,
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
        sectionsCount: Number.parseInt(r.sections_count || '0', 10),
        publishedAt: r.published_at ? new Date(r.published_at).toISOString() : null,
        updatedAt: new Date(r.updated_at).toISOString(),
      }));

      res.json({ items });
    } catch (error) {
      console.error('[ZENPRO BUILDER] List pages error:', error);
      res.status(500).json({ error: { code: 'PAGES_LIST_ERROR', message: 'Failed to load site pages.' } });
    }
  });

  router.post('/', requirePermission(db, 'pages.write'), async (req: AuthenticatedRequest, res) => {
    const parsed = createPageSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid page data.' },
      });
      return;
    }

    try {
      const slug = slugify(parsed.data.slug || parsed.data.titleId);
      if (!slug) {
        res.status(400).json({ error: { code: 'INVALID_SLUG', message: 'Please provide a valid URL slug.' } });
        return;
      }

      const pageId = crypto.randomUUID();
      const initialSections = instantiateTemplateBlocks(parsed.data.templateCode, () => crypto.randomUUID());

      await db.transaction(async (tx) => {
        if (parsed.data.isHomepage) {
          await tx.query('UPDATE site_pages SET is_homepage = FALSE WHERE is_homepage = TRUE');
        }

        await tx.query(
          `INSERT INTO site_pages (id, slug, template_code, status, is_homepage, author_id)
           VALUES ($1, $2, $3, 'DRAFT', $4, $5)`,
          [pageId, slug, parsed.data.templateCode, parsed.data.isHomepage, req.auth!.user.id]
        );

        await tx.query(
          `INSERT INTO site_page_translations (id, page_id, locale, title, seo_title, seo_description, translation_status)
           VALUES ($1, $2, 'id', $3, $4, $5, 'DRAFT')`,
          [
            crypto.randomUUID(),
            pageId,
            parsed.data.titleId,
            parsed.data.seoTitleId || null,
            parsed.data.seoDescriptionId || null,
          ]
        );

        await tx.query(
          `INSERT INTO site_page_translations (id, page_id, locale, title, seo_title, seo_description, translation_status)
           VALUES ($1, $2, 'en', $3, $4, $5, 'DRAFT')`,
          [
            crypto.randomUUID(),
            pageId,
            parsed.data.titleEn,
            parsed.data.seoTitleEn || null,
            parsed.data.seoDescriptionEn || null,
          ]
        );

        await replacePageSections(tx, pageId, initialSections);
        await appendPageRevision(
          tx,
          pageId,
          req.auth!.user.id,
          {
            titleId: parsed.data.titleId,
            titleEn: parsed.data.titleEn,
            sections: initialSections,
          },
          `Initial draft from template ${parsed.data.templateCode}`
        );

        await writeAuditLog(tx, {
          actorUserId: req.auth!.user.id,
          actorEmail: req.auth!.user.email,
          action: 'pages.create',
          entityType: 'site_page',
          entityId: pageId,
          status: 'SUCCESS',
          ...extractRequestMeta(req),
          metadata: { slug, templateCode: parsed.data.templateCode, isHomepage: parsed.data.isHomepage },
        });
      });

      const detail = await loadPageDetail(db, pageId);
      res.status(201).json({ item: detail });
    } catch (error: unknown) {
      if ((error as { code?: string })?.code === '23505') {
        res.status(409).json({ error: { code: 'SLUG_EXISTS', message: 'A page with this slug already exists.' } });
        return;
      }
      console.error('[ZENPRO BUILDER] Create page error:', error);
      res.status(500).json({ error: { code: 'PAGE_CREATE_ERROR', message: 'Failed to create site page.' } });
    }
  });

  router.get('/:id', requirePermission(db, 'pages.read'), async (req, res) => {
    try {
      const detail = await loadPageDetail(db, String(req.params.id));
      if (!detail) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Site page not found.' } });
        return;
      }
      res.json({ item: detail });
    } catch (error) {
      console.error('[ZENPRO BUILDER] Load page detail error:', error);
      res.status(500).json({ error: { code: 'PAGE_DETAIL_ERROR', message: 'Failed to load site page.' } });
    }
  });

  router.put('/:id/builder', requirePermission(db, 'website.builder.edit'), async (req: AuthenticatedRequest, res) => {
    const parsed = saveBuilderSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: {
          code: 'INVALID_BUILDER_SCHEMA',
          message: parsed.error.issues[0]?.message || 'Builder block schema validation failed.',
          issues: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
        },
      });
      return;
    }

    try {
      const pageId = String(req.params.id);
      const existing = await db.query<{ id: string; slug: string; template_code: string; is_homepage: boolean }>(
        'SELECT id, slug, template_code, is_homepage FROM site_pages WHERE id = $1 AND deleted_at IS NULL',
        [pageId]
      );
      if (existing.rows.length === 0) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Site page not found.' } });
        return;
      }

      const cur = existing.rows[0];
      const nextSlug = parsed.data.slug ? slugify(parsed.data.slug) : cur.slug;
      const nextHomepage = parsed.data.isHomepage ?? cur.is_homepage;
      let versionNumber = 1;

      await db.transaction(async (tx) => {
        if (nextHomepage && !cur.is_homepage) {
          await tx.query('UPDATE site_pages SET is_homepage = FALSE WHERE is_homepage = TRUE AND id <> $1', [pageId]);
        }

        await tx.query(
          `UPDATE site_pages
           SET slug = $1,
               template_code = $2,
               is_homepage = $3,
               updated_at = NOW()
           WHERE id = $4`,
          [nextSlug, parsed.data.templateCode ?? cur.template_code, nextHomepage, pageId]
        );

        await tx.query(
          `INSERT INTO site_page_translations (id, page_id, locale, title, seo_title, seo_description, translation_status, updated_at)
           VALUES ($1, $2, 'id', $3, $4, $5, 'DRAFT', NOW())
           ON CONFLICT (page_id, locale) DO UPDATE SET
             title = EXCLUDED.title,
             seo_title = EXCLUDED.seo_title,
             seo_description = EXCLUDED.seo_description,
             updated_at = NOW()`,
          [
            crypto.randomUUID(),
            pageId,
            parsed.data.titleId,
            parsed.data.seoTitleId || null,
            parsed.data.seoDescriptionId || null,
          ]
        );

        await tx.query(
          `INSERT INTO site_page_translations (id, page_id, locale, title, seo_title, seo_description, translation_status, updated_at)
           VALUES ($1, $2, 'en', $3, $4, $5, $6, NOW())
           ON CONFLICT (page_id, locale) DO UPDATE SET
             title = EXCLUDED.title,
             seo_title = EXCLUDED.seo_title,
             seo_description = EXCLUDED.seo_description,
             translation_status = COALESCE($6, site_page_translations.translation_status),
             updated_at = NOW()`,
          [
            crypto.randomUUID(),
            pageId,
            parsed.data.titleEn,
            parsed.data.seoTitleEn || null,
            parsed.data.seoDescriptionEn || null,
            parsed.data.translationStatusEn ?? 'DRAFT',
          ]
        );

        await replacePageSections(tx, pageId, parsed.data.sections);
        versionNumber = await appendPageRevision(
          tx,
          pageId,
          req.auth!.user.id,
          {
            titleId: parsed.data.titleId,
            titleEn: parsed.data.titleEn,
            seoTitleId: parsed.data.seoTitleId,
            seoDescriptionId: parsed.data.seoDescriptionId,
            seoTitleEn: parsed.data.seoTitleEn,
            seoDescriptionEn: parsed.data.seoDescriptionEn,
            sections: parsed.data.sections,
          },
          parsed.data.note || `Saved layout (${parsed.data.sections.length} blocks)`
        );

        await writeAuditLog(tx, {
          actorUserId: req.auth!.user.id,
          actorEmail: req.auth!.user.email,
          action: 'builder.save',
          entityType: 'site_page',
          entityId: pageId,
          status: 'SUCCESS',
          ...extractRequestMeta(req),
          metadata: { slug: nextSlug, blocksCount: parsed.data.sections.length, versionNumber },
        });
      });

      const detail = await loadPageDetail(db, pageId);
      res.json({ item: detail, versionNumber });
    } catch (error: unknown) {
      if ((error as { code?: string })?.code === '23505') {
        res.status(409).json({ error: { code: 'SLUG_EXISTS', message: 'Page slug already in use.' } });
        return;
      }
      console.error('[ZENPRO BUILDER] Save builder error:', error);
      res.status(500).json({ error: { code: 'BUILDER_SAVE_ERROR', message: 'Failed to save Visual Builder layout.' } });
    }
  });

  router.post('/:id/publish', requirePermission(db, 'pages.publish'), async (req: AuthenticatedRequest, res) => {
    try {
      const pageId = String(req.params.id);
      const detail = await loadPageDetail(db, pageId);
      if (!detail) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Site page not found.' } });
        return;
      }

      const validation = builderSectionsArraySchema.safeParse(detail.sections);
      if (!validation.success) {
        res.status(400).json({
          error: {
            code: 'INVALID_BUILDER_SCHEMA',
            message: validation.error.issues[0]?.message || 'Page contains invalid builder blocks.',
          },
        });
        return;
      }

      const publishEn = Boolean(req.body?.publishEnTranslation);

      await db.transaction(async (tx) => {
        await tx.query(
          `UPDATE site_pages SET status = 'PUBLISHED', published_at = NOW(), updated_at = NOW() WHERE id = $1`,
          [pageId]
        );
        await tx.query(
          `UPDATE site_page_translations SET translation_status = 'PUBLISHED', updated_at = NOW()
           WHERE page_id = $1 AND locale = 'id'`,
          [pageId]
        );
        if (publishEn) {
          await tx.query(
            `UPDATE site_page_translations SET translation_status = 'PUBLISHED', updated_at = NOW()
             WHERE page_id = $1 AND locale = 'en' AND LENGTH(TRIM(title)) > 0`,
            [pageId]
          );
        }

        await appendPageRevision(
          tx,
          pageId,
          req.auth!.user.id,
          {
            titleId: detail.titleId,
            titleEn: detail.titleEn,
            sections: detail.sections,
          },
          'Published to public website'
        );

        await writeAuditLog(tx, {
          actorUserId: req.auth!.user.id,
          actorEmail: req.auth!.user.email,
          action: 'pages.publish',
          entityType: 'site_page',
          entityId: pageId,
          status: 'SUCCESS',
          ...extractRequestMeta(req),
          metadata: { slug: detail.slug, publishEn },
        });
      });

      const updated = await loadPageDetail(db, pageId);
      res.json({ item: updated });
    } catch (error) {
      console.error('[ZENPRO BUILDER] Publish error:', error);
      res.status(500).json({ error: { code: 'PAGE_PUBLISH_ERROR', message: 'Failed to publish page.' } });
    }
  });

  router.post('/:id/unpublish', requirePermission(db, 'pages.publish'), async (req: AuthenticatedRequest, res) => {
    try {
      const pageId = String(req.params.id);
      const upd = await db.query(
        `UPDATE site_pages SET status = 'DRAFT', updated_at = NOW() WHERE id = $1 AND deleted_at IS NULL`,
        [pageId]
      );
      if (upd.rowCount === 0) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Site page not found.' } });
        return;
      }

      await writeAuditLog(db, {
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        action: 'pages.unpublish',
        entityType: 'site_page',
        entityId: pageId,
        status: 'SUCCESS',
        ...extractRequestMeta(req),
      });

      const detail = await loadPageDetail(db, pageId);
      res.json({ item: detail });
    } catch (error) {
      console.error('[ZENPRO BUILDER] Unpublish error:', error);
      res.status(500).json({ error: { code: 'PAGE_UNPUBLISH_ERROR', message: 'Failed to unpublish page.' } });
    }
  });

  router.get('/:id/revisions', requirePermission(db, 'pages.read'), async (req, res) => {
    try {
      const pageId = String(req.params.id);
      const rows = await db.query<{
        id: string;
        page_id: string;
        version_number: number;
        snapshot_json: unknown;
        note: string | null;
        created_by_email: string | null;
        created_at: Date | string;
      }>(
        `SELECT r.id, r.page_id, r.version_number, r.snapshot_json, r.note, u.email AS created_by_email, r.created_at
         FROM page_revisions r
         LEFT JOIN users u ON u.id = r.created_by_user_id
         WHERE r.page_id = $1
         ORDER BY r.version_number DESC
         LIMIT 50`,
        [pageId]
      );

      const items: PageRevisionItem[] = rows.rows.map((r) => {
        const snap = parsePropsJson(r.snapshot_json);
        const sectionsArr = Array.isArray(snap.sections) ? snap.sections : [];
        return {
          id: r.id,
          pageId: r.page_id,
          versionNumber: r.version_number,
          note: r.note,
          createdByEmail: r.created_by_email,
          createdAt: new Date(r.created_at).toISOString(),
          blocksCount: sectionsArr.length,
        };
      });

      res.json({ items });
    } catch (error) {
      console.error('[ZENPRO BUILDER] Revisions list error:', error);
      res.status(500).json({ error: { code: 'REVISIONS_ERROR', message: 'Failed to load revision history.' } });
    }
  });

  router.post(
    '/:id/revisions/:revisionId/restore',
    requirePermission(db, 'website.builder.edit'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const pageId = String(req.params.id);
        const revisionId = String(req.params.revisionId);

        const revRes = await db.query<{ version_number: number; snapshot_json: unknown }>(
          'SELECT version_number, snapshot_json FROM page_revisions WHERE id = $1 AND page_id = $2',
          [revisionId, pageId]
        );
        if (revRes.rows.length === 0) {
          res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Revision not found.' } });
          return;
        }

        const rev = revRes.rows[0];
        const snap = parsePropsJson(rev.snapshot_json);
        const sectionsValidation = builderSectionsArraySchema.safeParse(snap.sections || []);
        if (!sectionsValidation.success) {
          res.status(400).json({
            error: { code: 'CORRUPT_REVISION', message: 'Revision snapshot failed schema validation.' },
          });
          return;
        }

        let newVersion = 0;
        await db.transaction(async (tx) => {
          await replacePageSections(tx, pageId, sectionsValidation.data);
          if (typeof snap.titleId === 'string' && snap.titleId.trim()) {
            await tx.query(
              `UPDATE site_page_translations SET title = $1, updated_at = NOW() WHERE page_id = $2 AND locale = 'id'`,
              [snap.titleId, pageId]
            );
          }
          if (typeof snap.titleEn === 'string') {
            await tx.query(
              `UPDATE site_page_translations SET title = $1, updated_at = NOW() WHERE page_id = $2 AND locale = 'en'`,
              [snap.titleEn, pageId]
            );
          }
          await tx.query('UPDATE site_pages SET updated_at = NOW() WHERE id = $1', [pageId]);

          newVersion = await appendPageRevision(
            tx,
            pageId,
            req.auth!.user.id,
            snap,
            `Restored from revision v${rev.version_number}`
          );

          await writeAuditLog(tx, {
            actorUserId: req.auth!.user.id,
            actorEmail: req.auth!.user.email,
            action: 'builder.revision.restore',
            entityType: 'site_page',
            entityId: pageId,
            status: 'SUCCESS',
            ...extractRequestMeta(req),
            metadata: { restoredFromVersion: rev.version_number, newVersion },
          });
        });

        const detail = await loadPageDetail(db, pageId);
        res.json({ item: detail, restoredFromVersion: rev.version_number, versionNumber: newVersion });
      } catch (error) {
        console.error('[ZENPRO BUILDER] Restore revision error:', error);
        res.status(500).json({ error: { code: 'REVISION_RESTORE_ERROR', message: 'Failed to restore revision.' } });
      }
    }
  );

  router.delete('/:id', requirePermission(db, 'pages.write'), async (req: AuthenticatedRequest, res) => {
    try {
      const pageId = String(req.params.id);
      const upd = await db.query(
        'UPDATE site_pages SET deleted_at = NOW(), is_homepage = FALSE, updated_at = NOW() WHERE id = $1 AND deleted_at IS NULL',
        [pageId]
      );
      if (upd.rowCount === 0) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Site page not found.' } });
        return;
      }

      await writeAuditLog(db, {
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        action: 'pages.delete',
        entityType: 'site_page',
        entityId: pageId,
        status: 'SUCCESS',
        ...extractRequestMeta(req),
      });

      res.json({ ok: true });
    } catch (error) {
      console.error('[ZENPRO BUILDER] Delete page error:', error);
      res.status(500).json({ error: { code: 'PAGE_DELETE_ERROR', message: 'Failed to delete page.' } });
    }
  });

  return router;
}
