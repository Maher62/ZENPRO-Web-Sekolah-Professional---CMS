import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import type { AppConfig } from '../config/env';
import type { DbClient } from '../db/client';
import {
  extractRequestMeta,
  requireAuth,
  requireCsrf,
  requirePermission,
  type AuthenticatedRequest,
} from '../middleware/auth';
import { normalizeWhatsAppDigits } from '../security/crypto';
import { hashPassword, validatePasswordStrength } from '../security/password';
import { hasPermission } from '../security/rbac';
import { listAuditLogs, writeAuditLog } from '../services/auditService';
import { getVisitorAnalyticsSummary } from '../services/analyticsService';
import { revokeSessionById } from '../services/authService';
import { buildVersionedMediaUrl } from '../services/brandingService';
import type {
  AdminOverviewResponse,
  RoleCode,
  RoleDetail,
  SessionListItem,
  UserListItem,
} from '../../shared/types';

const VALID_ROLES = [
  'SUPER_ADMIN',
  'ADMIN',
  'EDITOR',
  'CONTRIBUTOR',
  'PPDB_OPERATOR',
  'COMPLAINT_HANDLER',
] as const;

const createUserSchema = z.object({
  fullName: z.string().trim().min(3, 'Full name must be at least 3 characters.').max(180),
  email: z.string().trim().email('Valid email address is required.').max(255),
  password: z.string().min(10, 'Password must be at least 10 characters.').max(128),
  roles: z.array(z.enum(VALID_ROLES)).min(1, 'Assign at least one role.'),
});

const updateUserStatusSchema = z.object({
  isActive: z.boolean(),
});

const updateUserRolesSchema = z.object({
  roles: z.array(z.enum(VALID_ROLES)).min(1, 'User must have at least one role.'),
});

const optionalTrimmedString = (maxLen: number) =>
  z
    .string()
    .trim()
    .max(maxLen)
    .nullable()
    .optional()
    .transform((v) => (v === '' ? null : v ?? null));

const HEX_COLOR_RX = /^#[0-9A-Fa-f]{6}$/;

const updateIdentitySchema = z.object({
  schoolName: z.string().trim().min(3).max(200),
  shortName: optionalTrimmedString(80),
  npsn: z.string().trim().regex(/^[0-9A-Za-z-]{6,20}$/, 'NPSN must be 6-20 alphanumeric characters.'),
  educationLevel: z.string().trim().min(2).max(32),
  schoolStatus: z.enum(['NEGERI', 'SWASTA']).optional().default('SWASTA'),
  accreditation: optionalTrimmedString(64),
  streetAddress: optionalTrimmedString(500),
  rtRw: optionalTrimmedString(32),
  village: optionalTrimmedString(120),
  district: optionalTrimmedString(120),
  city: z.string().trim().min(2).max(120),
  province: z.string().trim().min(2).max(120),
  country: z.string().trim().min(2).max(120),
  postalCode: optionalTrimmedString(20),
  phone: optionalTrimmedString(64),
  whatsappPrimary: z
    .string()
    .trim()
    .max(32)
    .nullable()
    .optional()
    .transform((v, ctx) => {
      if (!v) return null;
      if (!/^[0-9+\-\s()]+$/.test(v)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Nomor WhatsApp tidak valid. Gunakan angka format internasional seperti +6281234567890.',
        });
        return z.NEVER;
      }
      const rawDigits = v.replace(/\D/g, '');
      const e164Digits = rawDigits.startsWith('0') ? `62${rawDigits.slice(1)}` : rawDigits;
      const normalized = normalizeWhatsAppDigits(e164Digits);
      if (!normalized) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Nomor WhatsApp tidak valid. Gunakan 10-15 digit format internasional seperti +6281234567890.',
        });
        return z.NEVER;
      }
      return `+${normalized}`;
    }),
  email: z
    .union([z.string().trim().email('Invalid school email address.').max(255), z.literal(''), z.null()])
    .optional()
    .transform((v) => (v === '' ? null : v ?? null)),
  websiteUrl: z
    .union([
      z
        .string()
        .trim()
        .url('Website URL must start with http:// or https://')
        .refine((u) => /^https?:\/\//i.test(u), 'Only http:// and https:// URLs are allowed.'),
      z.literal(''),
      z.null(),
    ])
    .optional()
    .transform((v) => (v === '' ? null : v ?? null)),
  establishedYear: z
    .union([z.number().int().min(1900).max(2100), z.null()])
    .optional(),
  principalName: optionalTrimmedString(180),
  foundationName: optionalTrimmedString(200),
  setupCompleted: z.boolean().optional(),
  defaultLocale: z.enum(['id', 'en']).optional(),
  primaryColor: z.string().trim().regex(HEX_COLOR_RX, 'Primary color must be a 6-digit hex color.').optional(),
  accentColor: z.string().trim().regex(HEX_COLOR_RX, 'Accent color must be a 6-digit hex color.').optional(),
  siteTitleId: z.string().trim().min(3).max(200).optional(),
  siteTitleEn: z.string().trim().min(3).max(200).optional(),
  taglineId: z.string().trim().min(3).max(255).optional(),
  taglineEn: z.string().trim().min(3).max(255).optional(),
  metaDescriptionId: z.string().trim().min(10).max(500).optional(),
  metaDescriptionEn: z.string().trim().min(10).max(500).optional(),
  footerNoteId: optionalTrimmedString(500),
  footerNoteEn: optionalTrimmedString(500),
  schoolCopyright: optionalTrimmedString(255),
});

const uuidParamSchema = z.string().uuid('Invalid identifier format.');

export function createAdminRouter(db: DbClient, config: AppConfig): Router {
  const router = Router();

  // Every admin route requires valid session + CSRF check on mutations
  router.use(requireAuth(db));
  router.use(requireCsrf(db));

  // 1. Dashboard overview (real live counts from PostgreSQL)
  router.get(
    '/overview',
    requirePermission(db, 'dashboard.view'),
    async (_req: AuthenticatedRequest, res) => {
      try {
        const countQuery = async (sql: string): Promise<number> => {
          const r = await db.query<{ count: string }>(sql);
          return Number.parseInt(r.rows[0]?.count || '0', 10);
        };

        const [
          users,
          activeUsers,
          roles,
          permissions,
          activeSessions,
          auditLogs,
          sitePages,
          posts,
          pendingApprovalPosts,
          events,
          applications,
          complaints,
          mediaAssets,
          downloadDocuments,
          schemaTablesCount,
          recentAudit,
          analytics,
          maintRow,
        ] = await Promise.all([
          countQuery('SELECT COUNT(*)::text AS count FROM users WHERE deleted_at IS NULL'),
          countQuery(
            'SELECT COUNT(*)::text AS count FROM users WHERE deleted_at IS NULL AND is_active = TRUE'
          ),
          countQuery('SELECT COUNT(*)::text AS count FROM roles'),
          countQuery('SELECT COUNT(*)::text AS count FROM permissions'),
          countQuery(
            'SELECT COUNT(*)::text AS count FROM sessions WHERE revoked_at IS NULL AND expires_at > NOW()'
          ),
          countQuery('SELECT COUNT(*)::text AS count FROM audit_logs'),
          countQuery('SELECT COUNT(*)::text AS count FROM site_pages WHERE deleted_at IS NULL'),
          countQuery('SELECT COUNT(*)::text AS count FROM posts WHERE deleted_at IS NULL'),
          countQuery(
            "SELECT COUNT(*)::text AS count FROM posts WHERE deleted_at IS NULL AND status = 'PENDING_REVIEW'"
          ),
          countQuery('SELECT COUNT(*)::text AS count FROM events WHERE deleted_at IS NULL'),
          countQuery('SELECT COUNT(*)::text AS count FROM applications'),
          countQuery('SELECT COUNT(*)::text AS count FROM complaints'),
          countQuery('SELECT COUNT(*)::text AS count FROM media_assets WHERE deleted_at IS NULL'),
          countQuery(
            'SELECT COUNT(*)::text AS count FROM download_documents WHERE deleted_at IS NULL'
          ),
          countQuery(
            "SELECT COUNT(*)::text AS count FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name NOT LIKE '_zenpro%'"
          ),
          listAuditLogs(db, { page: 1, pageSize: 8 }),
          getVisitorAnalyticsSummary(db),
          db.query<{ maintenance_mode: boolean }>('SELECT maintenance_mode FROM website_settings ORDER BY created_at ASC LIMIT 1'),
        ]);

        const payload: AdminOverviewResponse = {
          databaseEngine: db.engine,
          maintenanceMode: Boolean(maintRow.rows[0]?.maintenance_mode),
          counts: {
            users,
            activeUsers,
            roles,
            permissions,
            activeSessions,
            auditLogs,
            sitePages,
            posts,
            pendingApprovalPosts,
            events,
            applications,
            complaints,
            mediaAssets,
            downloadDocuments,
          },
          analytics,
          recentAuditLogs: recentAudit.items,
          schemaTablesCount,
        };

        res.json(payload);
      } catch (error) {
        console.error('[ZENPRO ADMIN] Overview query failed:', error);
        res.status(500).json({
          error: { code: 'OVERVIEW_ERROR', message: 'Unable to load dashboard metrics.' },
        });
      }
    }
  );

  // 2. School & Website Identity Settings
  router.get(
    '/school-identity',
    requirePermission(db, 'settings.read'),
    async (_req: AuthenticatedRequest, res) => {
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
        }>('SELECT * FROM school_settings ORDER BY created_at ASC LIMIT 1');

        const webRes = await db.query<{
          id: string;
          default_locale: string;
          supported_locales: string[] | string;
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
        }>('SELECT * FROM website_settings ORDER BY created_at ASC LIMIT 1');

        if (schoolRes.rows.length === 0 || webRes.rows.length === 0) {
          res.status(404).json({
            error: { code: 'SETTINGS_NOT_FOUND', message: 'School identity not found.' },
          });
          return;
        }

        const s = schoolRes.rows[0];
        const w = webRes.rows[0];
        const brandingVersion = String(new Date(s.updated_at).getTime());
        const useCustom = Boolean(s.use_custom_favicon);
        const effectiveFaviconId = useCustom
          ? s.custom_favicon_asset_id || s.favicon_asset_id
          : s.auto_favicon_asset_id || s.favicon_asset_id;

        res.json({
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
            supportedLocales: Array.isArray(w.supported_locales)
              ? w.supported_locales
              : JSON.parse(w.supported_locales),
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
        });
      } catch (error) {
        console.error('[ZENPRO ADMIN] School identity fetch failed:', error);
        res.status(500).json({
          error: { code: 'SETTINGS_READ_ERROR', message: 'Unable to load school identity.' },
        });
      }
    }
  );

  router.patch(
    '/school-identity',
    requirePermission(db, 'settings.update'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = updateIdentitySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: {
            code: 'VALIDATION_ERROR',
            message: parsed.error.issues[0]?.message || 'Invalid identity settings.',
            issues: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
          },
        });
        return;
      }

      const d = parsed.data;
      const actor = req.auth!.user;

      try {
        const updated = await db.transaction(async (tx) => {
          const existingSchool = await tx.query<{ id: string; school_name: string; npsn: string }>(
            'SELECT id, school_name, npsn FROM school_settings ORDER BY created_at ASC LIMIT 1'
          );
          if (existingSchool.rows.length === 0) {
            throw new Error('SCHOOL_SETTINGS_MISSING');
          }
          const schoolId = existingSchool.rows[0].id;

          await tx.query(
            `UPDATE school_settings
             SET school_name = $1,
                 short_name = $2,
                 npsn = $3,
                 education_level = $4,
                 school_status = $5,
                 accreditation = $6,
                 street_address = $7,
                 rt_rw = $8,
                 village = $9,
                 district = $10,
                 city = $11,
                 province = $12,
                 country = $13,
                 postal_code = $14,
                 phone = $15,
                 whatsapp_primary = $16,
                 email = $17,
                 website_url = $18,
                 established_year = $19,
                 principal_name = $20,
                 foundation_name = $21,
                 setup_completed = COALESCE($22, setup_completed),
                 updated_at = NOW()
             WHERE id = $23`,
            [
              d.schoolName,
              d.shortName,
              d.npsn,
              d.educationLevel,
              d.schoolStatus,
              d.accreditation,
              d.streetAddress,
              d.rtRw,
              d.village,
              d.district,
              d.city,
              d.province,
              d.country,
              d.postalCode,
              d.phone,
              d.whatsappPrimary,
              d.email,
              d.websiteUrl,
              d.establishedYear !== undefined ? d.establishedYear : null,
              d.principalName,
              d.foundationName,
              d.setupCompleted !== undefined ? d.setupCompleted : null,
              schoolId,
            ]
          );

          const existingWeb = await tx.query<{ id: string }>(
            'SELECT id FROM website_settings ORDER BY created_at ASC LIMIT 1'
          );
          if (existingWeb.rows.length > 0) {
            await tx.query(
              `UPDATE website_settings
               SET default_locale = COALESCE($1, default_locale),
                   primary_color = COALESCE($2, primary_color),
                   accent_color = COALESCE($3, accent_color),
                   site_title_id = COALESCE($4, site_title_id),
                   site_title_en = COALESCE($5, site_title_en),
                   tagline_id = COALESCE($6, tagline_id),
                   tagline_en = COALESCE($7, tagline_en),
                   meta_description_id = COALESCE($8, meta_description_id),
                   meta_description_en = COALESCE($9, meta_description_en),
                   footer_note_id = $10,
                   footer_note_en = $11,
                   school_copyright = $12,
                   updated_at = NOW()
               WHERE id = $13`,
              [
                d.defaultLocale ?? null,
                d.primaryColor ?? null,
                d.accentColor ?? null,
                d.siteTitleId ?? null,
                d.siteTitleEn ?? null,
                d.taglineId ?? null,
                d.taglineEn ?? null,
                d.metaDescriptionId ?? null,
                d.metaDescriptionEn ?? null,
                d.footerNoteId !== undefined ? d.footerNoteId : null,
                d.footerNoteEn !== undefined ? d.footerNoteEn : null,
                d.schoolCopyright !== undefined ? d.schoolCopyright : null,
                existingWeb.rows[0].id,
              ]
            );
          }

          await writeAuditLog(tx, {
            actorUserId: actor.id,
            actorEmail: actor.email,
            action: 'school_settings.update',
            entityType: 'school_settings',
            entityId: schoolId,
            status: 'SUCCESS',
            ...extractRequestMeta(req),
            metadata: {
              previousSchoolName: existingSchool.rows[0].school_name,
              updatedSchoolName: d.schoolName,
              npsn: d.npsn,
              city: d.city,
              province: d.province,
              primaryColor: d.primaryColor,
              accentColor: d.accentColor,
            },
          });

          return schoolId;
        });

        res.json({ ok: true, id: updated });
      } catch (error) {
        console.error('[ZENPRO ADMIN] School identity update failed:', error);
        res.status(500).json({
          error: { code: 'SETTINGS_UPDATE_ERROR', message: 'Unable to save school identity.' },
        });
      }
    }
  );

  // 3. User Management (with RBAC enforcement & transaction safety)
  router.get(
    '/users',
    requirePermission(db, 'users.read'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
        const roleFilter = typeof req.query.role === 'string' ? req.query.role.trim() : '';

        const params: unknown[] = [];
        const where: string[] = ['u.deleted_at IS NULL'];

        if (search) {
          params.push(`%${search}%`);
          where.push(`(u.full_name ILIKE $${params.length} OR u.email ILIKE $${params.length})`);
        }
        if (roleFilter) {
          params.push(roleFilter);
          where.push(
            `EXISTS (SELECT 1 FROM user_roles ur2 INNER JOIN roles r2 ON r2.id = ur2.role_id WHERE ur2.user_id = u.id AND r2.code = $${params.length})`
          );
        }

        const usersRes = await db.query<{
          id: string;
          email: string;
          full_name: string;
          is_active: boolean;
          last_login_at: Date | string | null;
          locked_until: Date | string | null;
          failed_attempts: number;
          created_at: Date | string;
        }>(
          `SELECT u.id, u.email, u.full_name, u.is_active, u.last_login_at,
                  u.locked_until, u.failed_attempts, u.created_at
           FROM users u
           WHERE ${where.join(' AND ')}
           ORDER BY u.created_at DESC`,
          params
        );

        const roleLinksRes = await db.query<{ user_id: string; code: RoleCode }>(
          `SELECT ur.user_id, r.code
           FROM user_roles ur
           INNER JOIN roles r ON r.id = ur.role_id
           ORDER BY r.code ASC`
        );
        const rolesByUser = new Map<string, RoleCode[]>();
        for (const link of roleLinksRes.rows) {
          const arr = rolesByUser.get(link.user_id) || [];
          arr.push(link.code);
          rolesByUser.set(link.user_id, arr);
        }

        const items: UserListItem[] = usersRes.rows.map((u) => ({
          id: u.id,
          email: u.email,
          fullName: u.full_name,
          isActive: u.is_active,
          lastLoginAt: u.last_login_at ? new Date(u.last_login_at).toISOString() : null,
          lockedUntil: u.locked_until ? new Date(u.locked_until).toISOString() : null,
          failedAttempts: u.failed_attempts,
          createdAt: new Date(u.created_at).toISOString(),
          roles: rolesByUser.get(u.id) || [],
        }));

        res.json({ items, total: items.length });
      } catch (error) {
        console.error('[ZENPRO ADMIN] Users list failed:', error);
        res.status(500).json({
          error: { code: 'USERS_LIST_ERROR', message: 'Unable to load user directory.' },
        });
      }
    }
  );

  router.post(
    '/users',
    requirePermission(db, 'users.create'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = createUserSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: {
            code: 'VALIDATION_ERROR',
            message: parsed.error.issues[0]?.message || 'Invalid user data.',
            issues: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
          },
        });
        return;
      }

      const actor = req.auth!.user;
      const { fullName, email, password, roles } = parsed.data;
      const normalizedEmail = email.toLowerCase();

      // Only SUPER_ADMIN can grant SUPER_ADMIN role
      if (roles.includes('SUPER_ADMIN') && !actor.roles.includes('SUPER_ADMIN')) {
        await writeAuditLog(db, {
          actorUserId: actor.id,
          actorEmail: actor.email,
          action: 'authz.privilege_escalation_blocked',
          entityType: 'user',
          status: 'DENIED',
          ...extractRequestMeta(req),
          metadata: { attemptedRoles: roles, targetEmail: normalizedEmail },
        });
        res.status(403).json({
          error: {
            code: 'PRIVILEGE_ESCALATION_DENIED',
            message: 'Only SUPER_ADMIN may assign the SUPER_ADMIN role.',
          },
        });
        return;
      }

      const strength = validatePasswordStrength(password);
      if (!strength.valid) {
        res.status(400).json({
          error: { code: 'WEAK_PASSWORD', message: strength.errors[0], errors: strength.errors },
        });
        return;
      }

      const passwordHash = await hashPassword(password, config.bcryptCost);

      try {
        const createdUser = await db.transaction(async (tx) => {
          const dup = await tx.query<{ id: string }>(
            'SELECT id FROM users WHERE email = $1',
            [normalizedEmail]
          );
          if (dup.rows.length > 0) {
            return null;
          }

          const userId = crypto.randomUUID();
          await tx.query(
            `INSERT INTO users (id, email, full_name, password_hash, is_active)
             VALUES ($1, $2, $3, $4, TRUE)`,
            [userId, normalizedEmail, fullName, passwordHash]
          );

          for (const roleCode of roles) {
            const roleRes = await tx.query<{ id: string }>(
              'SELECT id FROM roles WHERE code = $1',
              [roleCode]
            );
            if (roleRes.rows.length > 0) {
              await tx.query(
                'INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
                [userId, roleRes.rows[0].id]
              );
            }
          }

          await writeAuditLog(tx, {
            actorUserId: actor.id,
            actorEmail: actor.email,
            action: 'users.create',
            entityType: 'user',
            entityId: userId,
            status: 'SUCCESS',
            ...extractRequestMeta(req),
            metadata: { targetEmail: normalizedEmail, fullName, roles },
          });

          return { id: userId, email: normalizedEmail, fullName, roles };
        });

        if (!createdUser) {
          res.status(409).json({
            error: {
              code: 'EMAIL_ALREADY_EXISTS',
              message: 'A user account with this email address already exists.',
            },
          });
          return;
        }

        res.status(201).json(createdUser);
      } catch (error) {
        console.error('[ZENPRO ADMIN] User creation failed:', error);
        res.status(500).json({
          error: { code: 'USER_CREATE_ERROR', message: 'Unable to create user account.' },
        });
      }
    }
  );

  router.patch(
    '/users/:id/status',
    requirePermission(db, 'users.update'),
    async (req: AuthenticatedRequest, res) => {
      const idCheck = uuidParamSchema.safeParse(req.params.id);
      if (!idCheck.success) {
        res.status(400).json({ error: { code: 'INVALID_ID', message: 'Invalid user ID.' } });
        return;
      }
      const parsed = updateUserStatusSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: { code: 'VALIDATION_ERROR', message: 'Invalid status payload.' },
        });
        return;
      }

      const targetUserId = idCheck.data;
      const actor = req.auth!.user;

      if (targetUserId === actor.id && !parsed.data.isActive) {
        res.status(400).json({
          error: {
            code: 'SELF_DEACTIVATION_BLOCKED',
            message: 'You cannot deactivate your own active administrator account.',
          },
        });
        return;
      }

      try {
        const result = await db.transaction(async (tx) => {
          const targetRes = await tx.query<{ id: string; email: string; is_active: boolean }>(
            'SELECT id, email, is_active FROM users WHERE id = $1 AND deleted_at IS NULL',
            [targetUserId]
          );
          if (targetRes.rows.length === 0) return 'NOT_FOUND' as const;

          // Prevent deactivating the last active SUPER_ADMIN
          if (!parsed.data.isActive) {
            const targetSuper = await tx.query<{ count: string }>(
              `SELECT COUNT(*)::text AS count
               FROM user_roles ur
               INNER JOIN roles r ON r.id = ur.role_id
               WHERE ur.user_id = $1 AND r.code = 'SUPER_ADMIN'`,
              [targetUserId]
            );
            if (Number.parseInt(targetSuper.rows[0]?.count || '0', 10) > 0) {
              const activeSupers = await tx.query<{ count: string }>(
                `SELECT COUNT(DISTINCT u.id)::text AS count
                 FROM users u
                 INNER JOIN user_roles ur ON ur.user_id = u.id
                 INNER JOIN roles r ON r.id = ur.role_id
                 WHERE r.code = 'SUPER_ADMIN' AND u.is_active = TRUE AND u.deleted_at IS NULL`
              );
              if (Number.parseInt(activeSupers.rows[0]?.count || '0', 10) <= 1) {
                return 'LAST_SUPER_ADMIN' as const;
              }
            }
          }

          await tx.query(
            `UPDATE users
             SET is_active = $1,
                 failed_attempts = CASE WHEN $1 = TRUE THEN 0 ELSE failed_attempts END,
                 locked_until = CASE WHEN $1 = TRUE THEN NULL ELSE locked_until END,
                 updated_at = NOW()
             WHERE id = $2`,
            [parsed.data.isActive, targetUserId]
          );

          if (!parsed.data.isActive) {
            await tx.query(
              'UPDATE sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL',
              [targetUserId]
            );
          }

          await writeAuditLog(tx, {
            actorUserId: actor.id,
            actorEmail: actor.email,
            action: parsed.data.isActive ? 'users.activate' : 'users.deactivate',
            entityType: 'user',
            entityId: targetUserId,
            status: 'SUCCESS',
            ...extractRequestMeta(req),
            metadata: { targetEmail: targetRes.rows[0].email, isActive: parsed.data.isActive },
          });

          return 'OK' as const;
        });

        if (result === 'NOT_FOUND') {
          res.status(404).json({ error: { code: 'USER_NOT_FOUND', message: 'User not found.' } });
          return;
        }
        if (result === 'LAST_SUPER_ADMIN') {
          res.status(400).json({
            error: {
              code: 'LAST_SUPER_ADMIN',
              message: 'Cannot deactivate the last active SUPER_ADMIN account.',
            },
          });
          return;
        }
        res.json({ ok: true, id: targetUserId, isActive: parsed.data.isActive });
      } catch (error) {
        console.error('[ZENPRO ADMIN] Status update failed:', error);
        res.status(500).json({
          error: { code: 'USER_STATUS_ERROR', message: 'Unable to update user status.' },
        });
      }
    }
  );

  router.patch(
    '/users/:id/roles',
    requirePermission(db, 'roles.assign'),
    async (req: AuthenticatedRequest, res) => {
      const idCheck = uuidParamSchema.safeParse(req.params.id);
      if (!idCheck.success) {
        res.status(400).json({ error: { code: 'INVALID_ID', message: 'Invalid user ID.' } });
        return;
      }
      const parsed = updateUserRolesSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: {
            code: 'VALIDATION_ERROR',
            message: parsed.error.issues[0]?.message || 'Invalid roles payload.',
          },
        });
        return;
      }

      const targetUserId = idCheck.data;
      const actor = req.auth!.user;
      const newRoles = Array.from(new Set(parsed.data.roles));

      if (newRoles.includes('SUPER_ADMIN') && !actor.roles.includes('SUPER_ADMIN')) {
        res.status(403).json({
          error: {
            code: 'PRIVILEGE_ESCALATION_DENIED',
            message: 'Only SUPER_ADMIN may assign SUPER_ADMIN role.',
          },
        });
        return;
      }

      try {
        const result = await db.transaction(async (tx) => {
          const targetRes = await tx.query<{ id: string; email: string }>(
            'SELECT id, email FROM users WHERE id = $1 AND deleted_at IS NULL',
            [targetUserId]
          );
          if (targetRes.rows.length === 0) return 'NOT_FOUND' as const;

          if (!newRoles.includes('SUPER_ADMIN')) {
            const hadSuper = await tx.query<{ count: string }>(
              `SELECT COUNT(*)::text AS count
               FROM user_roles ur INNER JOIN roles r ON r.id = ur.role_id
               WHERE ur.user_id = $1 AND r.code = 'SUPER_ADMIN'`,
              [targetUserId]
            );
            if (Number.parseInt(hadSuper.rows[0]?.count || '0', 10) > 0) {
              const otherSupers = await tx.query<{ count: string }>(
                `SELECT COUNT(DISTINCT u.id)::text AS count
                 FROM users u
                 INNER JOIN user_roles ur ON ur.user_id = u.id
                 INNER JOIN roles r ON r.id = ur.role_id
                 WHERE r.code = 'SUPER_ADMIN' AND u.is_active = TRUE AND u.deleted_at IS NULL AND u.id <> $1`,
                [targetUserId]
              );
              if (Number.parseInt(otherSupers.rows[0]?.count || '0', 10) === 0) {
                return 'LAST_SUPER_ADMIN' as const;
              }
            }
          }

          await tx.query('DELETE FROM user_roles WHERE user_id = $1', [targetUserId]);
          for (const roleCode of newRoles) {
            const roleRow = await tx.query<{ id: string }>(
              'SELECT id FROM roles WHERE code = $1',
              [roleCode]
            );
            if (roleRow.rows.length > 0) {
              await tx.query('INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2)', [
                targetUserId,
                roleRow.rows[0].id,
              ]);
            }
          }

          await writeAuditLog(tx, {
            actorUserId: actor.id,
            actorEmail: actor.email,
            action: 'users.roles.update',
            entityType: 'user',
            entityId: targetUserId,
            status: 'SUCCESS',
            ...extractRequestMeta(req),
            metadata: { targetEmail: targetRes.rows[0].email, newRoles },
          });

          return 'OK' as const;
        });

        if (result === 'NOT_FOUND') {
          res.status(404).json({ error: { code: 'USER_NOT_FOUND', message: 'User not found.' } });
          return;
        }
        if (result === 'LAST_SUPER_ADMIN') {
          res.status(400).json({
            error: {
              code: 'LAST_SUPER_ADMIN',
              message: 'Cannot remove SUPER_ADMIN role from the last active SUPER_ADMIN.',
            },
          });
          return;
        }
        res.json({ ok: true, id: targetUserId, roles: newRoles });
      } catch (error) {
        console.error('[ZENPRO ADMIN] Role update failed:', error);
        res.status(500).json({
          error: { code: 'ROLES_UPDATE_ERROR', message: 'Unable to update user roles.' },
        });
      }
    }
  );

  // 4. Roles & Permissions Matrix
  router.get(
    '/roles',
    requirePermission(db, 'roles.read'),
    async (_req: AuthenticatedRequest, res) => {
      try {
        const rolesRes = await db.query<{
          id: string;
          code: RoleCode;
          name: string;
          description: string;
          is_system: boolean;
          user_count: string;
        }>(
          `SELECT r.id, r.code, r.name, r.description, r.is_system,
                  COUNT(DISTINCT ur.user_id)::text AS user_count
           FROM roles r
           LEFT JOIN user_roles ur ON ur.role_id = r.id
           GROUP BY r.id
           ORDER BY r.created_at ASC, r.code ASC`
        );

        const permsRes = await db.query<{
          role_id: string;
          id: string;
          code: string;
          module: string;
          name: string;
        }>(
          `SELECT rp.role_id, p.id, p.code, p.module, p.name
           FROM role_permissions rp
           INNER JOIN permissions p ON p.id = rp.permission_id
           ORDER BY p.module ASC, p.code ASC`
        );

        const permsByRole = new Map<string, RoleDetail['permissions']>();
        for (const row of permsRes.rows) {
          const list = permsByRole.get(row.role_id) || [];
          list.push({ id: row.id, code: row.code, module: row.module, name: row.name });
          permsByRole.set(row.role_id, list);
        }

        const items: RoleDetail[] = rolesRes.rows.map((r) => ({
          id: r.id,
          code: r.code,
          name: r.name,
          description: r.description,
          isSystem: r.is_system,
          userCount: Number.parseInt(r.user_count || '0', 10),
          permissions: permsByRole.get(r.id) || [],
        }));

        const allPermsRes = await db.query<{
          id: string;
          code: string;
          module: string;
          name: string;
          description: string;
        }>(
          'SELECT id, code, module, name, description FROM permissions ORDER BY module ASC, code ASC'
        );

        res.json({ items, allPermissions: allPermsRes.rows });
      } catch (error) {
        console.error('[ZENPRO ADMIN] Roles list failed:', error);
        res.status(500).json({
          error: { code: 'ROLES_LIST_ERROR', message: 'Unable to load roles and permissions.' },
        });
      }
    }
  );

  // 4b. Granular Role Permission Assignment (Administrator / SUPER_ADMIN with roles.assign)
  const updateRolePermissionsSchema = z.object({
    permissionCodes: z.array(z.string().trim().min(2).max(96)).min(1, 'Role must keep at least one permission.'),
  });

  router.patch(
    '/roles/:id/permissions',
    requirePermission(db, 'roles.assign'),
    async (req: AuthenticatedRequest, res) => {
      const idCheck = uuidParamSchema.safeParse(req.params.id);
      if (!idCheck.success) {
        res.status(400).json({ error: { code: 'INVALID_ID', message: 'Invalid role ID.' } });
        return;
      }
      const parsed = updateRolePermissionsSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: {
            code: 'VALIDATION_ERROR',
            message: parsed.error.issues[0]?.message || 'Invalid permissions payload.',
          },
        });
        return;
      }

      const roleId = idCheck.data;
      const actor = req.auth!.user;
      const requestedCodes = Array.from(new Set(parsed.data.permissionCodes));

      try {
        const result = await db.transaction(async (tx) => {
          const roleRes = await tx.query<{ id: string; code: RoleCode; name: string }>(
            'SELECT id, code, name FROM roles WHERE id = $1',
            [roleId]
          );
          if (roleRes.rows.length === 0) return { kind: 'NOT_FOUND' as const };

          const targetRole = roleRes.rows[0];
          if (targetRole.code === 'SUPER_ADMIN') {
            return { kind: 'PROTECTED_ROLE' as const };
          }

          // Prevent privilege escalation into critical system permissions unless actor is SUPER_ADMIN
          const restrictedCodes = ['system.config', 'backup.manage', 'roles.assign'];
          if (
            !actor.roles.includes('SUPER_ADMIN') &&
            requestedCodes.some((c) => restrictedCodes.includes(c))
          ) {
            return { kind: 'ESCALATION_DENIED' as const };
          }

          const validPermsRes = await tx.query<{ id: string; code: string }>(
            'SELECT id, code FROM permissions WHERE code = ANY($1::text[])',
            [requestedCodes]
          );
          if (validPermsRes.rows.length !== requestedCodes.length) {
            return { kind: 'UNKNOWN_PERMISSION' as const };
          }

          await tx.query('DELETE FROM role_permissions WHERE role_id = $1', [roleId]);
          for (const perm of validPermsRes.rows) {
            await tx.query(
              'INSERT INTO role_permissions (role_id, permission_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
              [roleId, perm.id]
            );
          }

          await writeAuditLog(tx, {
            actorUserId: actor.id,
            actorEmail: actor.email,
            action: 'roles.permissions.update',
            entityType: 'role',
            entityId: roleId,
            status: 'SUCCESS',
            ...extractRequestMeta(req),
            metadata: { roleCode: targetRole.code, permissionCount: validPermsRes.rows.length },
          });

          return { kind: 'OK' as const, roleCode: targetRole.code, permissionCodes: requestedCodes };
        });

        if (result.kind === 'NOT_FOUND') {
          res.status(404).json({ error: { code: 'ROLE_NOT_FOUND', message: 'Role not found.' } });
          return;
        }
        if (result.kind === 'PROTECTED_ROLE') {
          res.status(400).json({
            error: {
              code: 'PROTECTED_ROLE',
              message: 'SUPER_ADMIN always retains full system permissions.',
            },
          });
          return;
        }
        if (result.kind === 'ESCALATION_DENIED') {
          res.status(403).json({
            error: {
              code: 'PRIVILEGE_ESCALATION_DENIED',
              message: 'Only SUPER_ADMIN may grant critical system permissions.',
            },
          });
          return;
        }
        if (result.kind === 'UNKNOWN_PERMISSION') {
          res.status(400).json({
            error: {
              code: 'UNKNOWN_PERMISSION',
              message: 'One or more requested permission codes do not exist.',
            },
          });
          return;
        }

        res.json({ ok: true, id: roleId, roleCode: result.roleCode, permissionCodes: result.permissionCodes });
      } catch (error) {
        console.error('[ZENPRO ADMIN] Role permissions update failed:', error);
        res.status(500).json({
          error: { code: 'ROLE_PERMS_UPDATE_ERROR', message: 'Unable to update role permissions.' },
        });
      }
    }
  );

  // 5. Audit Logs Viewer
  router.get(
    '/audit-logs',
    requirePermission(db, 'audit.read'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const page = Number.parseInt(String(req.query.page || '1'), 10) || 1;
        const pageSize = Number.parseInt(String(req.query.pageSize || '25'), 10) || 25;
        const action = typeof req.query.action === 'string' && req.query.action ? req.query.action : undefined;
        const status = typeof req.query.status === 'string' && req.query.status ? req.query.status : undefined;
        const search = typeof req.query.search === 'string' && req.query.search ? req.query.search : undefined;

        const result = await listAuditLogs(db, { page, pageSize, action, status, search });
        res.json(result);
      } catch (error) {
        console.error('[ZENPRO ADMIN] Audit logs query failed:', error);
        res.status(500).json({
          error: { code: 'AUDIT_LIST_ERROR', message: 'Unable to load audit logs.' },
        });
      }
    }
  );

  // 6. Active Sessions Management
  router.get(
    '/sessions',
    requirePermission(db, 'sessions.read'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const auth = req.auth!;
        const canViewAll = hasPermission(auth.user.permissions, 'sessions.revoke');

        const querySql = canViewAll
          ? `SELECT s.id, s.user_id, u.email AS user_email, u.full_name AS user_full_name,
                    s.ip_address, s.user_agent, s.expires_at, s.last_active_at, s.created_at
             FROM sessions s
             INNER JOIN users u ON u.id = s.user_id
             WHERE s.revoked_at IS NULL AND s.expires_at > NOW()
             ORDER BY s.last_active_at DESC`
          : `SELECT s.id, s.user_id, u.email AS user_email, u.full_name AS user_full_name,
                    s.ip_address, s.user_agent, s.expires_at, s.last_active_at, s.created_at
             FROM sessions s
             INNER JOIN users u ON u.id = s.user_id
             WHERE s.user_id = $1 AND s.revoked_at IS NULL AND s.expires_at > NOW()
             ORDER BY s.last_active_at DESC`;

        const rowsRes = await db.query<{
          id: string;
          user_id: string;
          user_email: string;
          user_full_name: string;
          ip_address: string | null;
          user_agent: string | null;
          expires_at: Date | string;
          last_active_at: Date | string;
          created_at: Date | string;
        }>(querySql, canViewAll ? [] : [auth.user.id]);

        const items: SessionListItem[] = rowsRes.rows.map((r) => ({
          id: r.id,
          userId: r.user_id,
          userEmail: r.user_email,
          userFullName: r.user_full_name,
          ipAddress: r.ip_address,
          userAgent: r.user_agent,
          expiresAt: new Date(r.expires_at).toISOString(),
          lastActiveAt: new Date(r.last_active_at).toISOString(),
          createdAt: new Date(r.created_at).toISOString(),
          isCurrent: r.id === auth.sessionId,
        }));

        res.json({ items });
      } catch (error) {
        console.error('[ZENPRO ADMIN] Sessions list failed:', error);
        res.status(500).json({
          error: { code: 'SESSIONS_LIST_ERROR', message: 'Unable to load active sessions.' },
        });
      }
    }
  );

  router.delete(
    '/sessions/:id',
    requirePermission(db, 'sessions.read'),
    async (req: AuthenticatedRequest, res) => {
      const idCheck = uuidParamSchema.safeParse(req.params.id);
      if (!idCheck.success) {
        res.status(400).json({ error: { code: 'INVALID_ID', message: 'Invalid session ID.' } });
        return;
      }

      const auth = req.auth!;
      const sessionId = idCheck.data;

      try {
        const targetRes = await db.query<{ user_id: string }>(
          'SELECT user_id FROM sessions WHERE id = $1 AND revoked_at IS NULL',
          [sessionId]
        );
        if (targetRes.rows.length === 0) {
          res.status(404).json({ error: { code: 'SESSION_NOT_FOUND', message: 'Session not found.' } });
          return;
        }

        const isOwner = targetRes.rows[0].user_id === auth.user.id;
        const canRevokeAny = hasPermission(auth.user.permissions, 'sessions.revoke');

        if (!isOwner && !canRevokeAny) {
          await writeAuditLog(db, {
            actorUserId: auth.user.id,
            actorEmail: auth.user.email,
            action: 'authz.idor_session_revoke_blocked',
            entityType: 'session',
            entityId: sessionId,
            status: 'DENIED',
            ...extractRequestMeta(req),
          });
          res.status(403).json({
            error: {
              code: 'FORBIDDEN',
              message: 'You are not permitted to revoke another user session.',
            },
          });
          return;
        }

        await revokeSessionById(
          db,
          sessionId,
          { id: auth.user.id, email: auth.user.email },
          'sessions.revoke',
          extractRequestMeta(req)
        );
        res.json({ ok: true, id: sessionId });
      } catch (error) {
        console.error('[ZENPRO ADMIN] Session revoke failed:', error);
        res.status(500).json({
          error: { code: 'SESSION_REVOKE_ERROR', message: 'Unable to revoke session.' },
        });
      }
    }
  );

  return router;
}
