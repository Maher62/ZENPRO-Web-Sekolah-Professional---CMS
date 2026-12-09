import { Router } from 'express';
import type { BuilderBlock } from '../../shared/builderSchema';
import type { PostType, PublicCmsBundle } from '../../shared/cmsTypes';
import type {
  PublicChannelsPayload,
  PublicSearchResult,
  WhatsAppChannelCode,
} from '../../shared/ppdbTypes';
import {
  normalizeHeroFocalPoint,
  type ExternalAppIconKey,
  type ExternalAppPlacement,
  type PublicNavNode,
} from '../../shared/phase101Types';
import {
  SOCIAL_PLATFORM_LABELS,
  type PublicMultimediaVideo,
  type PublicSocialMediaPost,
  type SocialContentType,
  type SocialPlatform,
} from '../../shared/multimediaTypes';
import {
  normalizeProfileFocalPoint,
  type PublicAlumniMemory,
  type PublicGtkProfile,
  type PublicPrincipalWelcome,
} from '../../shared/phase102bTypes';
import type { Locale, PublicIdentityPayload } from '../../shared/types';
import type { DbClient } from '../db/client';
import { createRateLimiter } from '../middleware/rateLimit';
import { buildWhatsAppUrl } from '../security/crypto';
import { recordPublicPageView } from '../services/analyticsService';
import { buildVersionedMediaUrl } from '../services/brandingService';
import { getPublicMediaUrl } from '../storage/storageDriver';

function parseLocale(raw: unknown): Locale {
  return String(raw || '').toLowerCase() === 'en' ? 'en' : 'id';
}

function parseParagraphs(raw: unknown): string[] {
  const obj = typeof raw === 'string' ? (JSON.parse(raw) as Record<string, unknown>) : (raw as Record<string, unknown>);
  return obj && Array.isArray(obj.paragraphs) ? obj.paragraphs.map((p) => String(p)) : [];
}

function parseJsonObject(raw: unknown): Record<string, unknown> {
  if (typeof raw === 'string') return JSON.parse(raw) as Record<string, unknown>;
  return (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
}

export function createPublicRouter(db: DbClient): Router {
  const router = Router();

  router.get('/identity', async (_req, res) => {
    try {
      const schoolRes = await db.query<{
        id: string;
        school_name: string;
        short_name: string | null;
        npsn: string;
        education_level: string;
        school_status: string | null;
        accreditation: string | null;
        street_address: string | null;
        rt_rw: string | null;
        village: string | null;
        district: string | null;
        city: string;
        province: string;
        country: string;
        postal_code: string | null;
        phone: string | null;
        whatsapp_primary: string | null;
        email: string | null;
        website_url: string | null;
        established_year: number | null;
        principal_name: string | null;
        foundation_name: string | null;
        logo_asset_id: string | null;
        favicon_asset_id: string | null;
        auto_favicon_asset_id: string | null;
        custom_favicon_asset_id: string | null;
        use_custom_favicon: boolean | null;
        setup_completed: boolean | null;
        updated_at: Date | string;
      }>(
        `SELECT *
         FROM school_settings
         ORDER BY created_at ASC
         LIMIT 1`
      );

      const webRes = await db.query<{
        id: string;
        default_locale: string;
        supported_locales: Locale[] | string;
        primary_color: string;
        accent_color: string;
        site_title_id: string;
        site_title_en: string;
        tagline_id: string;
        tagline_en: string;
        meta_description_id: string;
        meta_description_en: string;
        footer_note_id: string | null;
        footer_note_en: string | null;
        school_copyright: string | null;
        maintenance_mode: boolean;
        updated_at: Date | string;
      }>(
        `SELECT *
         FROM website_settings
         ORDER BY created_at ASC
         LIMIT 1`
      );

      if (schoolRes.rows.length === 0 || webRes.rows.length === 0) {
        res.status(503).json({
          error: {
            code: 'IDENTITY_NOT_INITIALIZED',
            message: 'School identity configuration has not been seeded.',
          },
        });
        return;
      }

      const s = schoolRes.rows[0];
      const w = webRes.rows[0];
      const supportedLocales: Locale[] = Array.isArray(w.supported_locales)
        ? w.supported_locales
        : (JSON.parse(w.supported_locales) as Locale[]);
      const brandingVersion = String(new Date(s.updated_at).getTime());
      const useCustom = Boolean(s.use_custom_favicon);
      const effectiveFaviconId = useCustom
        ? s.custom_favicon_asset_id || s.favicon_asset_id
        : s.auto_favicon_asset_id || s.favicon_asset_id;

      const payload: PublicIdentityPayload = {
        school: {
          id: s.id,
          schoolName: s.school_name,
          shortName: s.short_name,
          npsn: s.npsn,
          educationLevel: s.education_level,
          schoolStatus: s.school_status === 'NEGERI' ? 'NEGERI' : 'SWASTA',
          accreditation: s.accreditation,
          streetAddress: s.street_address,
          rtRw: s.rt_rw,
          village: s.village,
          district: s.district,
          city: s.city,
          province: s.province,
          country: s.country,
          postalCode: s.postal_code,
          phone: s.phone,
          whatsappPrimary: s.whatsapp_primary,
          email: s.email,
          websiteUrl: s.website_url,
          establishedYear: s.established_year,
          principalName: s.principal_name,
          foundationName: s.foundation_name,
          logoAssetId: s.logo_asset_id,
          logoUrl: buildVersionedMediaUrl(s.logo_asset_id, brandingVersion),
          faviconAssetId: effectiveFaviconId,
          faviconUrl: buildVersionedMediaUrl(effectiveFaviconId, brandingVersion),
          autoFaviconAssetId: s.auto_favicon_asset_id,
          autoFaviconUrl: buildVersionedMediaUrl(s.auto_favicon_asset_id, brandingVersion),
          customFaviconAssetId: s.custom_favicon_asset_id,
          customFaviconUrl: buildVersionedMediaUrl(s.custom_favicon_asset_id, brandingVersion),
          useCustomFavicon: useCustom,
          setupCompleted: Boolean(s.setup_completed),
          brandingVersion,
          updatedAt: new Date(s.updated_at).toISOString(),
        },
        website: {
          id: w.id,
          defaultLocale: w.default_locale === 'en' ? 'en' : 'id',
          supportedLocales,
          primaryColor: w.primary_color,
          accentColor: w.accent_color,
          siteTitleId: w.site_title_id,
          siteTitleEn: w.site_title_en,
          taglineId: w.tagline_id,
          taglineEn: w.tagline_en,
          metaDescriptionId: w.meta_description_id,
          metaDescriptionEn: w.meta_description_en,
          footerNoteId: w.footer_note_id,
          footerNoteEn: w.footer_note_en,
          schoolCopyright: w.school_copyright,
          maintenanceMode: w.maintenance_mode,
          updatedAt: new Date(w.updated_at).toISOString(),
        },
        phase: {
          current: 10,
          label: 'Production v1.1 — Dynamic Branding, Hero Carousel & External App Integration',
          modulesReady: [
            'PostgreSQL Modular Schema (67 Tables)',
            'Dynamic School Identity, Theme Tokens & First-Run Setup Wizard',
            'Logo Upload, Media Library Selection & Proportional Auto-Favicon Generator',
            'Hero Carousel / Sliding Banner & Conflict-Safe Visual Website Builder',
            'Live Database-Driven Header, Submenu Dropdown, Mobile & Footer Navigation',
            'External School Application Integration (HTTPS-Validated)',
            'Session, CSRF, Self-Service Account Security & Granular 6-Role RBAC',
            'PPDB/SPMB Online Admissions, Private Complaints, Gallery, Events & Downloads',
            'Dynamic SEO, Visitor Analytics, Maintenance Mode & Transactional Backup/Restore',
          ],
        },
        developerCredit: {
          productName: 'ZENPRO WEBSITE SEKOLAH PROFESSIONAL',
          productIdentity: 'ZENPRO for Education',
          tagline: 'Official School Website & Integrated Content Management System',
          copyright: '© 2026 Maher Zen. All Rights Reserved.',
        },
      };

      res.json(payload);
    } catch (error) {
      console.error('[ZENPRO PUBLIC] Failed to load public identity:', error);
      res.status(500).json({
        error: {
          code: 'PUBLIC_IDENTITY_ERROR',
          message: 'Unable to load school identity configuration.',
        },
      });
    }
  });

  // Aggregated published public CMS bundle with Indonesian fallback when EN is draft/missing
  router.get('/cms', async (req, res) => {
    try {
      const locale = parseLocale(req.query.locale);

      const postsRes = await db.query<{
        id: string;
        post_type: string;
        slug: string;
        published_at: Date | string | null;
        featured_media_id: string | null;
        featured_vis: string | null;
        cat_id: string | null;
        cat_en: string | null;
        id_title: string | null;
        id_excerpt: string | null;
        id_body: unknown;
        en_title: string | null;
        en_excerpt: string | null;
        en_body: unknown;
        en_status: string | null;
      }>(
        `SELECT p.id, p.post_type, p.slug, p.published_at, p.featured_media_id, m.visibility AS featured_vis,
                ci.name AS cat_id, ce.name AS cat_en,
                ti.title AS id_title, ti.excerpt AS id_excerpt, ti.body_rich_text AS id_body,
                te.title AS en_title, te.excerpt AS en_excerpt, te.body_rich_text AS en_body,
                te.translation_status AS en_status
         FROM posts p
         LEFT JOIN media_assets m ON m.id = p.featured_media_id AND m.deleted_at IS NULL
         LEFT JOIN post_category_translations ci ON ci.category_id = p.category_id AND ci.locale = 'id'
         LEFT JOIN post_category_translations ce ON ce.category_id = p.category_id AND ce.locale = 'en'
         LEFT JOIN post_translations ti ON ti.post_id = p.id AND ti.locale = 'id'
         LEFT JOIN post_translations te ON te.post_id = p.id AND te.locale = 'en'
         WHERE p.status = 'PUBLISHED' AND p.deleted_at IS NULL
         ORDER BY p.published_at DESC NULLS LAST, p.updated_at DESC
         LIMIT 24`
      );

      const posts = postsRes.rows.map((r) => {
        const hasPublishedEn =
          locale === 'en' && r.en_status === 'PUBLISHED' && Boolean(r.en_title && r.en_title.trim().length > 0);
        return {
          id: r.id,
          postType: r.post_type as PostType,
          slug: r.slug,
          title: hasPublishedEn ? r.en_title! : r.id_title || r.slug,
          excerpt: hasPublishedEn ? r.en_excerpt || '' : r.id_excerpt || '',
          paragraphs: hasPublishedEn ? parseParagraphs(r.en_body) : parseParagraphs(r.id_body),
          categoryName: locale === 'en' ? r.cat_en || r.cat_id : r.cat_id,
          featuredImageUrl:
            r.featured_media_id && r.featured_vis === 'PUBLIC'
              ? getPublicMediaUrl(r.featured_media_id, 'PUBLIC')
              : null,
          publishedAt: r.published_at ? new Date(r.published_at).toISOString() : null,
          usedFallback: locale === 'en' && !hasPublishedEn,
        };
      });

      const profilesRes = await db.query<{
        section_key: string;
        media_id: string | null;
        media_vis: string | null;
        ti_title: string | null;
        ti_content: string | null;
        te_title: string | null;
        te_content: string | null;
      }>(
        `SELECT sp.section_key, sp.media_id, m.visibility AS media_vis,
                ti.title AS ti_title, ti.content AS ti_content,
                te.title AS te_title, te.content AS te_content
         FROM school_profiles sp
         LEFT JOIN media_assets m ON m.id = sp.media_id AND m.deleted_at IS NULL
         LEFT JOIN school_profile_translations ti ON ti.profile_id = sp.id AND ti.locale = 'id'
         LEFT JOIN school_profile_translations te ON te.profile_id = sp.id AND te.locale = 'en'
         WHERE sp.status = 'PUBLISHED'
         ORDER BY sp.section_key ASC`
      );

      const profiles = profilesRes.rows.map((r) => ({
        sectionKey: r.section_key,
        title: locale === 'en' && r.te_title?.trim() ? r.te_title : r.ti_title || r.section_key,
        content: locale === 'en' && r.te_content?.trim() ? r.te_content : r.ti_content || '',
        imageUrl: r.media_id && r.media_vis === 'PUBLIC' ? getPublicMediaUrl(r.media_id, 'PUBLIC') : null,
      }));

      const facilitiesRes = await db.query<{
        id: string;
        slug: string;
        media_id: string | null;
        media_vis: string | null;
        name_id: string | null;
        desc_id: string | null;
        name_en: string | null;
        desc_en: string | null;
      }>(
        `SELECT f.id, f.slug, f.media_id, m.visibility AS media_vis,
                ti.name AS name_id, ti.description AS desc_id,
                te.name AS name_en, te.description AS desc_en
         FROM school_facilities f
         LEFT JOIN media_assets m ON m.id = f.media_id AND m.deleted_at IS NULL
         LEFT JOIN school_facility_translations ti ON ti.facility_id = f.id AND ti.locale = 'id'
         LEFT JOIN school_facility_translations te ON te.facility_id = f.id AND te.locale = 'en'
         WHERE f.is_visible = TRUE AND f.deleted_at IS NULL
         ORDER BY f.sort_order ASC`
      );
      const facilities = facilitiesRes.rows.map((r) => ({
        id: r.id,
        slug: r.slug,
        name: locale === 'en' && r.name_en?.trim() ? r.name_en : r.name_id || r.slug,
        description: locale === 'en' && r.desc_en?.trim() ? r.desc_en : r.desc_id || '',
        imageUrl: r.media_id && r.media_vis === 'PUBLIC' ? getPublicMediaUrl(r.media_id, 'PUBLIC') : null,
      }));

      const achievementsRes = await db.query<{
        id: string;
        achieved_date: Date | string | null;
        level: string;
        media_id: string | null;
        media_vis: string | null;
        title_id: string | null;
        desc_id: string | null;
        title_en: string | null;
        desc_en: string | null;
      }>(
        `SELECT a.id, a.achieved_date, a.level, a.media_id, m.visibility AS media_vis,
                ti.title AS title_id, ti.description AS desc_id,
                te.title AS title_en, te.description AS desc_en
         FROM school_achievements a
         LEFT JOIN media_assets m ON m.id = a.media_id AND m.deleted_at IS NULL
         LEFT JOIN school_achievement_translations ti ON ti.achievement_id = a.id AND ti.locale = 'id'
         LEFT JOIN school_achievement_translations te ON te.achievement_id = a.id AND te.locale = 'en'
         WHERE a.is_visible = TRUE AND a.deleted_at IS NULL
         ORDER BY a.achieved_date DESC NULLS LAST`
      );
      const achievements = achievementsRes.rows.map((r) => ({
        id: r.id,
        title: locale === 'en' && r.title_en?.trim() ? r.title_en : r.title_id || '',
        description: locale === 'en' && r.desc_en?.trim() ? r.desc_en : r.desc_id || '',
        level: r.level,
        achievedDate: r.achieved_date ? new Date(r.achieved_date).toISOString().slice(0, 10) : null,
        imageUrl: r.media_id && r.media_vis === 'PUBLIC' ? getPublicMediaUrl(r.media_id, 'PUBLIC') : null,
      }));

      const principalSchoolRes = await db.query<{ principal_name: string | null }>(
        'SELECT principal_name FROM school_settings ORDER BY created_at ASC LIMIT 1'
      );
      const principalProfileRes = await db.query<{
        media_id: string | null;
        media_vis: string | null;
        person_title: string | null;
        photo_focal_point: string | null;
        closing_signature: string | null;
        ti_title: string | null;
        ti_content: string | null;
        te_title: string | null;
        te_content: string | null;
      }>(
        `SELECT sp.media_id, m.visibility AS media_vis, sp.person_title,
                sp.photo_focal_point, sp.closing_signature,
                ti.title AS ti_title, ti.content AS ti_content,
                te.title AS te_title, te.content AS te_content
         FROM school_profiles sp
         LEFT JOIN media_assets m ON m.id = sp.media_id AND m.deleted_at IS NULL
         LEFT JOIN school_profile_translations ti ON ti.profile_id = sp.id AND ti.locale = 'id'
         LEFT JOIN school_profile_translations te ON te.profile_id = sp.id AND te.locale = 'en'
         WHERE sp.section_key = 'PRINCIPAL_MESSAGE'
           AND sp.status = 'PUBLISHED'
           AND COALESCE(sp.is_active, TRUE) = TRUE
         LIMIT 1`
      );
      let principalWelcome: PublicPrincipalWelcome | null = null;
      if (principalProfileRes.rows.length > 0) {
        const pr = principalProfileRes.rows[0];
        principalWelcome = {
          principalName: principalSchoolRes.rows[0]?.principal_name || '',
          personTitle: pr.person_title || (locale === 'en' ? 'School Principal' : 'Kepala Sekolah'),
          title: locale === 'en' && pr.te_title?.trim() ? pr.te_title : pr.ti_title || 'Sambutan Kepala Sekolah',
          content: locale === 'en' && pr.te_content?.trim() ? pr.te_content : pr.ti_content || '',
          closingSignature: pr.closing_signature || null,
          photoUrl: pr.media_id && pr.media_vis === 'PUBLIC' ? getPublicMediaUrl(pr.media_id, 'PUBLIC') : null,
          photoFocalPoint: normalizeProfileFocalPoint(pr.photo_focal_point),
        };
      }

      const staffRes = await db.query<{
        id: string;
        staff_type: string;
        full_name: string;
        pos_id: string | null;
        pos_en: string | null;
        department: string | null;
        subject_area: string | null;
        bio_id: string | null;
        bio_en: string | null;
        message_id: string | null;
        message_en: string | null;
        photo_media_id: string | null;
        photo_focal_point: string | null;
        media_vis: string | null;
      }>(
        `SELECT s.id, s.staff_type, s.full_name, p.name_id AS pos_id, p.name_en AS pos_en,
                s.department, s.subject_area, s.bio_id, s.bio_en,
                s.message_id, s.message_en, s.photo_media_id, s.photo_focal_point,
                m.visibility AS media_vis
         FROM staff_profiles s
         LEFT JOIN staff_positions p ON p.id = s.position_id
         LEFT JOIN media_assets m ON m.id = s.photo_media_id AND m.deleted_at IS NULL
         WHERE s.is_visible = TRUE
           AND COALESCE(s.is_active, TRUE) = TRUE
           AND COALESCE(s.status, 'PUBLISHED') = 'PUBLISHED'
           AND s.deleted_at IS NULL
         ORDER BY s.sort_order ASC, s.full_name ASC`
      );
      const staff: PublicGtkProfile[] = staffRes.rows.map((r) => ({
        id: r.id,
        staffType: (r.staff_type === 'STAFF' ? 'STAFF' : 'TEACHER') as 'TEACHER' | 'STAFF',
        fullName: r.full_name,
        positionName: locale === 'en' ? r.pos_en || r.pos_id : r.pos_id,
        department: r.department,
        subjectArea: r.subject_area,
        bio: locale === 'en' && r.bio_en?.trim() ? r.bio_en : r.bio_id,
        message: locale === 'en' && r.message_en?.trim() ? r.message_en : r.message_id,
        photoUrl:
          r.photo_media_id && r.media_vis === 'PUBLIC' ? getPublicMediaUrl(r.photo_media_id, 'PUBLIC') : null,
        photoFocalPoint: normalizeProfileFocalPoint(r.photo_focal_point),
      }));

      const alumniRes = await db.query<{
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
         WHERE a.status = 'PUBLISHED' AND a.is_visible = TRUE AND a.deleted_at IS NULL
         ORDER BY a.is_featured DESC, a.display_order ASC, a.published_at DESC NULLS LAST, a.created_at DESC
         LIMIT 24`
      );
      const alumniMemories: PublicAlumniMemory[] = alumniRes.rows.map((r) => ({
        id: r.id,
        alumniName: r.alumni_name,
        photoUrl:
          r.photo_media_id && r.media_vis === 'PUBLIC' ? getPublicMediaUrl(r.photo_media_id, 'PUBLIC') : null,
        photoFocalPoint: normalizeProfileFocalPoint(r.photo_focal_point),
        batchYear: r.batch_year,
        graduationYear: r.graduation_year,
        category: r.category,
        message: r.message,
        isFeatured: r.is_featured,
        publishedAt: r.published_at ? new Date(r.published_at).toISOString() : null,
      }));

      const programsRes = await db.query<{
        id: string;
        code: string;
        slug: string;
        cover_media_id: string | null;
        media_vis: string | null;
        name_id: string | null;
        summary_id: string | null;
        desc_id: string | null;
        name_en: string | null;
        summary_en: string | null;
        desc_en: string | null;
      }>(
        `SELECT sp.id, sp.code, sp.slug, sp.cover_media_id, m.visibility AS media_vis,
                ti.name AS name_id, ti.summary AS summary_id, ti.description AS desc_id,
                te.name AS name_en, te.summary AS summary_en, te.description AS desc_en
         FROM study_programs sp
         LEFT JOIN media_assets m ON m.id = sp.cover_media_id AND m.deleted_at IS NULL
         LEFT JOIN study_program_translations ti ON ti.study_program_id = sp.id AND ti.locale = 'id'
         LEFT JOIN study_program_translations te ON te.study_program_id = sp.id AND te.locale = 'en'
         WHERE sp.is_active = TRUE AND sp.deleted_at IS NULL
         ORDER BY sp.sort_order ASC, sp.code ASC`
      );
      const studyPrograms = programsRes.rows.map((r) => ({
        id: r.id,
        code: r.code,
        slug: r.slug,
        name: locale === 'en' && r.name_en?.trim() ? r.name_en : r.name_id || r.code,
        summary: locale === 'en' && r.summary_en?.trim() ? r.summary_en : r.summary_id || '',
        description: locale === 'en' && r.desc_en?.trim() ? r.desc_en : r.desc_id || '',
        coverImageUrl:
          r.cover_media_id && r.media_vis === 'PUBLIC' ? getPublicMediaUrl(r.cover_media_id, 'PUBLIC') : null,
      }));

      const navRes = await db.query<{
        id: string;
        parent_id: string | null;
        location: string;
        slug_path: string;
        target_blank: boolean;
        label_id: string | null;
        label_en: string | null;
      }>(
        `SELECT i.id, i.parent_id, m.location, i.slug_path, i.target_blank,
                ti.label AS label_id, te.label AS label_en
         FROM navigation_items i
         JOIN navigation_menus m ON m.id = i.menu_id
         LEFT JOIN navigation_item_translations ti ON ti.navigation_item_id = i.id AND ti.locale = 'id'
         LEFT JOIN navigation_item_translations te ON te.navigation_item_id = i.id AND te.locale = 'en'
         WHERE i.is_visible = TRUE
         ORDER BY i.sort_order ASC, i.created_at ASC`
      );

      const buildNavTree = (locationFilter: string): PublicNavNode[] => {
        const subset = navRes.rows.filter((n) => n.location === locationFilter);
        const byId = new Map<string, PublicNavNode>();
        const roots: PublicNavNode[] = [];

        for (const n of subset) {
          const isExternal = /^https:\/\//i.test(n.slug_path);
          byId.set(n.id, {
            id: n.id,
            parentId: n.parent_id,
            label: locale === 'en' && n.label_en?.trim() ? n.label_en : n.label_id || n.slug_path,
            slugPath: n.slug_path,
            targetBlank: n.target_blank || isExternal,
            isExternal,
            children: [],
          });
        }

        for (const node of byId.values()) {
          if (node.parentId && byId.has(node.parentId) && node.parentId !== node.id) {
            const parent = byId.get(node.parentId)!;
            if (!parent.parentId) {
              parent.children.push(node);
              continue;
            }
          }
          roots.push(node);
        }

        return roots;
      };

      const headerNav = buildNavTree('HEADER');
      const footerNav = buildNavTree('FOOTER');
      const mobileNav = buildNavTree('MOBILE');
      const ctaAppsNav = buildNavTree('CTA_APPS');

      // Active Hero Carousel slides
      const heroRes = await db.query<{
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
      }>(
        `SELECT hs.id, hs.media_id, m.visibility AS media_vis,
                hs.title_id, hs.title_en, hs.description_id, hs.description_en,
                hs.cta_label_id, hs.cta_label_en, hs.cta_url, hs.focal_point, hs.sort_order
         FROM hero_slides hs
         LEFT JOIN media_assets m ON m.id = hs.media_id AND m.deleted_at IS NULL
         WHERE hs.is_active = TRUE
         ORDER BY hs.sort_order ASC, hs.created_at ASC
         LIMIT 12`
      );
      const heroSlides = heroRes.rows.map((r) => ({
        id: r.id,
        imageUrl: r.media_id && r.media_vis === 'PUBLIC' ? getPublicMediaUrl(r.media_id, 'PUBLIC') : null,
        title: locale === 'en' && r.title_en?.trim() ? r.title_en : r.title_id,
        description: locale === 'en' && r.description_en?.trim() ? r.description_en : r.description_id,
        ctaLabel:
          locale === 'en' && r.cta_label_en?.trim()
            ? r.cta_label_en
            : r.cta_label_id || null,
        ctaUrl: r.cta_url,
        focalPoint: normalizeHeroFocalPoint(r.focal_point),
        sortOrder: r.sort_order,
      }));

      // Active External Applications
      const appsRes = await db.query<{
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
        open_in_new_tab: boolean;
      }>(
        `SELECT id, name_id, name_en, description_id, description_en,
                app_url, icon_key, button_color, placement, sort_order, open_in_new_tab
         FROM external_apps
         WHERE is_active = TRUE
         ORDER BY sort_order ASC, created_at ASC`
      );
      const externalApps = appsRes.rows.map((r) => ({
        id: r.id,
        name: locale === 'en' && r.name_en?.trim() ? r.name_en : r.name_id,
        description: locale === 'en' && r.description_en?.trim() ? r.description_en : r.description_id,
        appUrl: r.app_url,
        iconKey: r.icon_key as ExternalAppIconKey,
        buttonColor: r.button_color,
        placement: r.placement as ExternalAppPlacement,
        sortOrder: r.sort_order,
        openInNewTab: r.open_in_new_tab,
      }));

      // Check if an administrator published a Visual Builder Homepage
      const homeRes = await db.query<{
        id: string;
        slug: string;
        ti_title: string | null;
        ti_seo_title: string | null;
        ti_seo_desc: string | null;
        te_title: string | null;
        te_seo_title: string | null;
        te_seo_desc: string | null;
        te_status: string | null;
      }>(
        `SELECT p.id, p.slug,
                ti.title AS ti_title, ti.seo_title AS ti_seo_title, ti.seo_description AS ti_seo_desc,
                te.title AS te_title, te.seo_title AS te_seo_title, te.seo_description AS te_seo_desc,
                te.translation_status AS te_status
         FROM site_pages p
         LEFT JOIN site_page_translations ti ON ti.page_id = p.id AND ti.locale = 'id'
         LEFT JOIN site_page_translations te ON te.page_id = p.id AND te.locale = 'en'
         WHERE p.is_homepage = TRUE AND p.status = 'PUBLISHED' AND p.deleted_at IS NULL
         LIMIT 1`
      );

      let homepagePage: PublicCmsBundle['homepagePage'] = null;
      if (homeRes.rows.length > 0) {
        const hp = homeRes.rows[0];
        const secRes = await db.query<{
          id: string;
          block_type: string;
          is_visible: boolean;
          props_json: unknown;
        }>(
          `SELECT id, block_type, is_visible, props_json
           FROM page_sections
           WHERE page_id = $1 AND is_visible = TRUE
           ORDER BY sort_order ASC`,
          [hp.id]
        );
        const useEn = locale === 'en' && hp.te_status === 'PUBLISHED' && Boolean(hp.te_title?.trim());
        homepagePage = {
          id: hp.id,
          slug: hp.slug,
          title: useEn ? hp.te_title! : hp.ti_title || hp.slug,
          seoTitle: useEn ? hp.te_seo_title : hp.ti_seo_title,
          seoDescription: useEn ? hp.te_seo_desc : hp.ti_seo_desc,
          sections: secRes.rows.map((s) => ({
            id: s.id,
            blockType: s.block_type as BuilderBlock['blockType'],
            isVisible: s.is_visible,
            props: parseJsonObject(s.props_json),
          })),
        };
      }

      const videosRes = await db.query<{
        id: string;
        title: string;
        description: string;
        youtube_url: string;
        video_id: string;
        embed_url: string;
        thumbnail_url: string | null;
        category: string;
        published_at: Date | string | null;
        display_order: number;
        is_featured: boolean;
        embed_available: boolean;
        author_name: string | null;
      }>(
        `SELECT v.id, v.title, v.description, v.youtube_url, v.video_id, v.embed_url,
                v.thumbnail_url, v.category, v.published_at, v.display_order,
                v.is_featured, v.embed_available, u.full_name AS author_name
         FROM multimedia_videos v
         LEFT JOIN users u ON u.id = v.author_id
         WHERE v.status = 'PUBLISHED' AND v.is_visible = TRUE AND v.deleted_at IS NULL
         ORDER BY v.is_featured DESC, v.display_order ASC, v.published_at DESC NULLS LAST, v.created_at DESC
         LIMIT 12`
      );

      const videos: PublicMultimediaVideo[] = videosRes.rows.map((r) => ({
        id: r.id,
        title: r.title,
        description: r.description,
        youtubeUrl: r.youtube_url,
        videoId: r.video_id,
        embedUrl: r.embed_url,
        thumbnailUrl: r.thumbnail_url,
        category: r.category,
        authorName: r.author_name,
        publishedAt: r.published_at ? new Date(r.published_at).toISOString() : null,
        displayOrder: r.display_order,
        isFeatured: r.is_featured,
        embedAvailable: r.embed_available,
      }));

      const socialRes = await db.query<{
        id: string;
        platform: string;
        content_type: string;
        original_url: string;
        embed_url: string | null;
        title: string;
        caption: string;
        thumbnail_url: string | null;
        category: string;
        published_at: Date | string | null;
        display_order: number;
        is_featured: boolean;
        embed_available: boolean;
        author_name: string | null;
      }>(
        `SELECT s.id, s.platform, s.content_type, s.original_url, s.embed_url,
                s.title, s.caption, s.thumbnail_url, s.category, s.published_at,
                s.display_order, s.is_featured, s.embed_available, u.full_name AS author_name
         FROM social_media_posts s
         LEFT JOIN users u ON u.id = s.author_id
         WHERE s.status = 'PUBLISHED' AND s.is_visible = TRUE AND s.deleted_at IS NULL
         ORDER BY s.is_featured DESC, s.display_order ASC, s.published_at DESC NULLS LAST, s.created_at DESC
         LIMIT 12`
      );

      const socialPosts: PublicSocialMediaPost[] = socialRes.rows.map((r) => {
        const platform = r.platform as SocialPlatform;
        return {
          id: r.id,
          platform,
          platformLabel: SOCIAL_PLATFORM_LABELS[platform] || platform,
          contentType: r.content_type as SocialContentType,
          originalUrl: r.original_url,
          embedUrl: r.embed_url,
          title: r.title,
          caption: r.caption,
          thumbnailUrl: r.thumbnail_url,
          category: r.category,
          authorName: r.author_name,
          publishedAt: r.published_at ? new Date(r.published_at).toISOString() : null,
          displayOrder: r.display_order,
          isFeatured: r.is_featured,
          embedAvailable: r.embed_available,
        };
      });

      const bundle: PublicCmsBundle = {
        locale,
        posts,
        profiles,
        facilities,
        achievements,
        staff,
        principalWelcome,
        alumniMemories,
        studyPrograms,
        navigation: {
          header: headerNav,
          footer: footerNav,
          mobile: mobileNav,
          ctaApps: ctaAppsNav,
        },
        heroSlides,
        externalApps,
        videos,
        socialPosts,
        homepagePage,
      };

      res.json(bundle);
    } catch (error) {
      console.error('[ZENPRO PUBLIC] Failed to load CMS bundle:', error);
      res.status(500).json({ error: { code: 'PUBLIC_CMS_ERROR', message: 'Failed to load public school content.' } });
    }
  });

  // Public single post by slug (STRICTLY status = 'PUBLISHED')
  router.get('/posts/:slug', async (req, res) => {
    try {
      const locale = parseLocale(req.query.locale);
      const slug = String(req.params.slug || '').trim();

      const rows = await db.query<{
        id: string;
        post_type: string;
        slug: string;
        published_at: Date | string | null;
        featured_media_id: string | null;
        featured_vis: string | null;
        cat_id: string | null;
        cat_en: string | null;
        id_title: string | null;
        id_excerpt: string | null;
        id_body: unknown;
        id_seo_title: string | null;
        id_seo_desc: string | null;
        en_title: string | null;
        en_excerpt: string | null;
        en_body: unknown;
        en_seo_title: string | null;
        en_seo_desc: string | null;
        en_status: string | null;
      }>(
        `SELECT p.id, p.post_type, p.slug, p.published_at, p.featured_media_id, m.visibility AS featured_vis,
                ci.name AS cat_id, ce.name AS cat_en,
                ti.title AS id_title, ti.excerpt AS id_excerpt, ti.body_rich_text AS id_body,
                ti.seo_title AS id_seo_title, ti.seo_description AS id_seo_desc,
                te.title AS en_title, te.excerpt AS en_excerpt, te.body_rich_text AS en_body,
                te.seo_title AS en_seo_title, te.seo_description AS en_seo_desc,
                te.translation_status AS en_status
         FROM posts p
         LEFT JOIN media_assets m ON m.id = p.featured_media_id AND m.deleted_at IS NULL
         LEFT JOIN post_category_translations ci ON ci.category_id = p.category_id AND ci.locale = 'id'
         LEFT JOIN post_category_translations ce ON ce.category_id = p.category_id AND ce.locale = 'en'
         LEFT JOIN post_translations ti ON ti.post_id = p.id AND ti.locale = 'id'
         LEFT JOIN post_translations te ON te.post_id = p.id AND te.locale = 'en'
         WHERE p.slug = $1 AND p.status = 'PUBLISHED' AND p.deleted_at IS NULL
         LIMIT 1`,
        [slug]
      );

      if (rows.rows.length === 0) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Published article not found.' } });
        return;
      }

      const r = rows.rows[0];
      const hasPublishedEn =
        locale === 'en' && r.en_status === 'PUBLISHED' && Boolean(r.en_title && r.en_title.trim().length > 0);

      res.json({
        item: {
          id: r.id,
          postType: r.post_type as PostType,
          slug: r.slug,
          title: hasPublishedEn ? r.en_title! : r.id_title || r.slug,
          excerpt: hasPublishedEn ? r.en_excerpt || '' : r.id_excerpt || '',
          paragraphs: hasPublishedEn ? parseParagraphs(r.en_body) : parseParagraphs(r.id_body),
          seoTitle: hasPublishedEn ? r.en_seo_title : r.id_seo_title,
          seoDescription: hasPublishedEn ? r.en_seo_desc : r.id_seo_desc,
          categoryName: locale === 'en' ? r.cat_en || r.cat_id : r.cat_id,
          featuredImageUrl:
            r.featured_media_id && r.featured_vis === 'PUBLIC'
              ? getPublicMediaUrl(r.featured_media_id, 'PUBLIC')
              : null,
          publishedAt: r.published_at ? new Date(r.published_at).toISOString() : null,
          usedFallback: locale === 'en' && !hasPublishedEn,
        },
      });
    } catch (error) {
      console.error('[ZENPRO PUBLIC] Post detail error:', error);
      res.status(500).json({ error: { code: 'PUBLIC_POST_ERROR', message: 'Failed to load published post.' } });
    }
  });

  // Public published Visual Builder page by slug (STRICTLY status = 'PUBLISHED')
  router.get('/pages/:slug', async (req, res) => {
    try {
      const locale = parseLocale(req.query.locale);
      const slug = String(req.params.slug || '').trim();

      const pageRes = await db.query<{
        id: string;
        slug: string;
        template_code: string;
        published_at: Date | string | null;
        ti_title: string | null;
        ti_seo_title: string | null;
        ti_seo_desc: string | null;
        te_title: string | null;
        te_seo_title: string | null;
        te_seo_desc: string | null;
        te_status: string | null;
      }>(
        `SELECT p.id, p.slug, p.template_code, p.published_at,
                ti.title AS ti_title, ti.seo_title AS ti_seo_title, ti.seo_description AS ti_seo_desc,
                te.title AS te_title, te.seo_title AS te_seo_title, te.seo_description AS te_seo_desc,
                te.translation_status AS te_status
         FROM site_pages p
         LEFT JOIN site_page_translations ti ON ti.page_id = p.id AND ti.locale = 'id'
         LEFT JOIN site_page_translations te ON te.page_id = p.id AND te.locale = 'en'
         WHERE p.slug = $1 AND p.status = 'PUBLISHED' AND p.deleted_at IS NULL
         LIMIT 1`,
        [slug]
      );

      if (pageRes.rows.length === 0) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Published page not found.' } });
        return;
      }

      const p = pageRes.rows[0];
      const secRes = await db.query<{
        id: string;
        block_type: string;
        is_visible: boolean;
        props_json: unknown;
      }>(
        `SELECT id, block_type, is_visible, props_json
         FROM page_sections
         WHERE page_id = $1 AND is_visible = TRUE
         ORDER BY sort_order ASC`,
        [p.id]
      );

      const useEn = locale === 'en' && p.te_status === 'PUBLISHED' && Boolean(p.te_title?.trim());

      res.json({
        item: {
          id: p.id,
          slug: p.slug,
          templateCode: p.template_code,
          title: useEn ? p.te_title! : p.ti_title || p.slug,
          seoTitle: useEn ? p.te_seo_title : p.ti_seo_title,
          seoDescription: useEn ? p.te_seo_desc : p.ti_seo_desc,
          usedFallback: locale === 'en' && !useEn,
          publishedAt: p.published_at ? new Date(p.published_at).toISOString() : null,
          sections: secRes.rows.map((s) => ({
            id: s.id,
            blockType: s.block_type as BuilderBlock['blockType'],
            isVisible: s.is_visible,
            props: parseJsonObject(s.props_json),
          })),
        },
      });
    } catch (error) {
      console.error('[ZENPRO PUBLIC] Page detail error:', error);
      res.status(500).json({ error: { code: 'PUBLIC_PAGE_ERROR', message: 'Failed to load published page.' } });
    }
  });

  // Phase 4: Active WhatsApp Click-to-Chat channels, visible Social Media links & school map coords
  router.get('/channels', async (req, res) => {
    try {
      const locale = parseLocale(req.query.locale);
      const [waRes, socialRes, mapRes] = await Promise.all([
        db.query<{
          id: string;
          channel_code: string;
          label_id: string;
          label_en: string;
          phone_number_e164: string | null;
          default_message_id: string | null;
          default_message_en: string | null;
          is_active: boolean;
        }>(
          `SELECT id, channel_code, label_id, label_en, phone_number_e164,
                  default_message_id, default_message_en, is_active
           FROM whatsapp_settings
           WHERE is_active = TRUE AND phone_number_e164 IS NOT NULL
           ORDER BY CASE channel_code WHEN 'GENERAL' THEN 1 WHEN 'PPDB' THEN 2 ELSE 3 END`
        ),
        db.query<{
          id: string;
          platform: string;
          label: string;
          url: string | null;
          is_visible: boolean;
          sort_order: number;
        }>(
          `SELECT id, platform, label, url, is_visible, sort_order
           FROM social_media_links
           WHERE is_visible = TRUE AND url IS NOT NULL
           ORDER BY sort_order ASC, platform ASC`
        ),
        db.query<{ map_latitude: string | number | null; map_longitude: string | number | null }>(
          'SELECT map_latitude, map_longitude FROM school_settings ORDER BY created_at ASC LIMIT 1'
        ),
      ]);

      const whatsapp = waRes.rows
        .map((r) => {
          const msg = locale === 'en' ? r.default_message_en || r.default_message_id : r.default_message_id;
          const waUrl = buildWhatsAppUrl(r.phone_number_e164, msg);
          if (!waUrl) return null;
          return {
            id: r.id,
            channelCode: r.channel_code as WhatsAppChannelCode,
            labelId: r.label_id,
            labelEn: r.label_en,
            label: locale === 'en' ? r.label_en : r.label_id,
            phoneNumberE164: r.phone_number_e164,
            defaultMessageId: r.default_message_id,
            defaultMessageEn: r.default_message_en,
            defaultMessage: msg,
            isActive: r.is_active,
            waUrl,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      const mapRow = mapRes.rows[0];
      const payload: PublicChannelsPayload = {
        whatsapp,
        socialLinks: socialRes.rows.map((r) => ({
          id: r.id,
          platform: r.platform,
          label: r.label,
          url: r.url,
          isVisible: r.is_visible,
          sortOrder: r.sort_order,
        })),
        map: {
          latitude: mapRow?.map_latitude != null ? Number(mapRow.map_latitude) : null,
          longitude: mapRow?.map_longitude != null ? Number(mapRow.map_longitude) : null,
        },
      };

      res.json(payload);
    } catch (error) {
      console.error('[ZENPRO PUBLIC] Channels load failed:', error);
      res.status(500).json({ error: { code: 'PUBLIC_CHANNELS_ERROR', message: 'Failed to load public channels.' } });
    }
  });

  // Phase 4: Global public search across PUBLISHED / VISIBLE school content only
  router.get('/search', async (req, res) => {
    try {
      const locale = parseLocale(req.query.locale);
      const q = String(req.query.q || '').trim().slice(0, 120);

      if (q.length < 2) {
        const empty: PublicSearchResult = {
          query: q,
          locale,
          totalCount: 0,
          posts: [],
          pages: [],
          studyPrograms: [],
          facilities: [],
          staff: [],
        };
        res.json(empty);
        return;
      }

      const pattern = `%${q}%`;

      const [postsRes, pagesRes, programsRes, facilitiesRes, staffRes] = await Promise.all([
        db.query<{
          id: string;
          post_type: string;
          slug: string;
          published_at: Date | string | null;
          id_title: string | null;
          id_excerpt: string | null;
          en_title: string | null;
          en_excerpt: string | null;
          en_status: string | null;
        }>(
          `SELECT p.id, p.post_type, p.slug, p.published_at,
                  ti.title AS id_title, ti.excerpt AS id_excerpt,
                  te.title AS en_title, te.excerpt AS en_excerpt, te.translation_status AS en_status
           FROM posts p
           LEFT JOIN post_translations ti ON ti.post_id = p.id AND ti.locale = 'id'
           LEFT JOIN post_translations te ON te.post_id = p.id AND te.locale = 'en'
           WHERE p.status = 'PUBLISHED' AND p.deleted_at IS NULL
             AND (
               ti.title ILIKE $1 OR ti.excerpt ILIKE $1
               OR (te.translation_status = 'PUBLISHED' AND (te.title ILIKE $1 OR te.excerpt ILIKE $1))
             )
           ORDER BY p.published_at DESC NULLS LAST
           LIMIT 10`,
          [pattern]
        ),
        db.query<{
          id: string;
          slug: string;
          ti_title: string | null;
          te_title: string | null;
          te_status: string | null;
        }>(
          `SELECT p.id, p.slug, ti.title AS ti_title, te.title AS te_title, te.translation_status AS te_status
           FROM site_pages p
           LEFT JOIN site_page_translations ti ON ti.page_id = p.id AND ti.locale = 'id'
           LEFT JOIN site_page_translations te ON te.page_id = p.id AND te.locale = 'en'
           WHERE p.status = 'PUBLISHED' AND p.deleted_at IS NULL
             AND (
               ti.title ILIKE $1 OR p.slug ILIKE $1
               OR (te.translation_status = 'PUBLISHED' AND te.title ILIKE $1)
             )
           ORDER BY p.updated_at DESC
           LIMIT 10`,
          [pattern]
        ),
        db.query<{
          id: string;
          code: string;
          slug: string;
          name_id: string | null;
          summary_id: string | null;
          name_en: string | null;
          summary_en: string | null;
        }>(
          `SELECT sp.id, sp.code, sp.slug,
                  ti.name AS name_id, ti.summary AS summary_id,
                  te.name AS name_en, te.summary AS summary_en
           FROM study_programs sp
           LEFT JOIN study_program_translations ti ON ti.study_program_id = sp.id AND ti.locale = 'id'
           LEFT JOIN study_program_translations te ON te.study_program_id = sp.id AND te.locale = 'en'
           WHERE sp.is_active = TRUE AND sp.deleted_at IS NULL
             AND (
               sp.code ILIKE $1 OR ti.name ILIKE $1 OR ti.summary ILIKE $1
               OR te.name ILIKE $1 OR te.summary ILIKE $1
             )
           ORDER BY sp.sort_order ASC
           LIMIT 10`,
          [pattern]
        ),
        db.query<{
          id: string;
          slug: string;
          name_id: string | null;
          desc_id: string | null;
          name_en: string | null;
          desc_en: string | null;
        }>(
          `SELECT f.id, f.slug, ti.name AS name_id, ti.description AS desc_id,
                  te.name AS name_en, te.description AS desc_en
           FROM school_facilities f
           LEFT JOIN school_facility_translations ti ON ti.facility_id = f.id AND ti.locale = 'id'
           LEFT JOIN school_facility_translations te ON te.facility_id = f.id AND te.locale = 'en'
           WHERE f.is_visible = TRUE AND f.deleted_at IS NULL
             AND (ti.name ILIKE $1 OR ti.description ILIKE $1 OR te.name ILIKE $1 OR te.description ILIKE $1)
           ORDER BY f.sort_order ASC
           LIMIT 10`,
          [pattern]
        ),
        db.query<{
          id: string;
          staff_type: string;
          full_name: string;
          department: string | null;
          pos_id: string | null;
          pos_en: string | null;
        }>(
          `SELECT s.id, s.staff_type, s.full_name, s.department, p.name_id AS pos_id, p.name_en AS pos_en
           FROM staff_profiles s
           LEFT JOIN staff_positions p ON p.id = s.position_id
           WHERE s.is_visible = TRUE
             AND COALESCE(s.is_active, TRUE) = TRUE
             AND COALESCE(s.status, 'PUBLISHED') = 'PUBLISHED'
             AND s.deleted_at IS NULL
             AND (s.full_name ILIKE $1 OR s.department ILIKE $1 OR s.subject_area ILIKE $1 OR p.name_id ILIKE $1 OR p.name_en ILIKE $1)
           ORDER BY s.sort_order ASC, s.full_name ASC
           LIMIT 10`,
          [pattern]
        ),
      ]);

      const posts = postsRes.rows.map((r) => {
        const useEn = locale === 'en' && r.en_status === 'PUBLISHED' && Boolean(r.en_title?.trim());
        return {
          id: r.id,
          postType: r.post_type,
          slug: r.slug,
          title: useEn ? r.en_title! : r.id_title || r.slug,
          excerpt: useEn ? r.en_excerpt || '' : r.id_excerpt || '',
          publishedAt: r.published_at ? new Date(r.published_at).toISOString() : null,
        };
      });

      const pages = pagesRes.rows.map((r) => {
        const useEn = locale === 'en' && r.te_status === 'PUBLISHED' && Boolean(r.te_title?.trim());
        return {
          id: r.id,
          slug: r.slug,
          title: useEn ? r.te_title! : r.ti_title || r.slug,
        };
      });

      const studyPrograms = programsRes.rows.map((r) => ({
        id: r.id,
        code: r.code,
        slug: r.slug,
        name: locale === 'en' && r.name_en?.trim() ? r.name_en : r.name_id || r.code,
        summary: locale === 'en' && r.summary_en?.trim() ? r.summary_en : r.summary_id || '',
      }));

      const facilities = facilitiesRes.rows.map((r) => ({
        id: r.id,
        slug: r.slug,
        name: locale === 'en' && r.name_en?.trim() ? r.name_en : r.name_id || r.slug,
        description: locale === 'en' && r.desc_en?.trim() ? r.desc_en : r.desc_id || '',
      }));

      const staff = staffRes.rows.map((r) => ({
        id: r.id,
        staffType: (r.staff_type === 'STAFF' ? 'STAFF' : 'TEACHER') as 'TEACHER' | 'STAFF',
        fullName: r.full_name,
        positionName: locale === 'en' ? r.pos_en || r.pos_id : r.pos_id,
        department: r.department,
      }));

      const result: PublicSearchResult = {
        query: q,
        locale,
        totalCount: posts.length + pages.length + studyPrograms.length + facilities.length + staff.length,
        posts,
        pages,
        studyPrograms,
        facilities,
        staff,
      };
      res.json(result);
    } catch (error) {
      console.error('[ZENPRO PUBLIC] Global search error:', error);
      res.status(500).json({ error: { code: 'PUBLIC_SEARCH_ERROR', message: 'Failed to execute public search.' } });
    }
  });

  // Phase 8: Privacy-safe daily pageview counter (zero PII, zero IP storage)
  const pageviewLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: 120,
    keyPrefix: 'public-pageview',
  });

  router.post('/pageview', pageviewLimiter, async (req, res) => {
    try {
      const rawPath = typeof req.body?.path === 'string' ? req.body.path : '';
      const result = await recordPublicPageView(db, rawPath);
      if (!result.recorded) {
        res.status(400).json({ error: { code: 'INVALID_PATH', message: 'Invalid public page path.' } });
        return;
      }
      res.status(202).json({ ok: true, path: result.path, locale: result.locale });
    } catch (error) {
      console.error('[ZENPRO PUBLIC] Pageview tracking error:', error);
      res.status(500).json({ error: { code: 'PAGEVIEW_ERROR', message: 'Unable to record pageview.' } });
    }
  });

  return router;
}
