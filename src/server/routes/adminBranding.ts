import { Router, type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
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
import { writeAuditLog } from '../services/auditService';
import {
  generateSquareFaviconPng,
  getBrandingState,
  savePublicBrandAsset,
  validateBrandImage,
} from '../services/brandingService';
import { createStorageDriver } from '../storage/storageDriver';

const brandUploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
});

const selectLogoSchema = z.object({
  mediaAssetId: z.string().uuid('Media asset ID harus berformat UUID yang valid.'),
});

function handleSingleFileUpload(req: Request, res: Response, next: NextFunction): void {
  brandUploadMiddleware.single('file')(req, res, (err: unknown) => {
    if (err) {
      const message =
        err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE'
          ? 'Ukuran gambar melebihi batas maksimal 5 MB.'
          : 'Permintaan unggah berkas gambar tidak valid.';
      res.status(400).json({ error: { code: 'UPLOAD_ERROR', message } });
      return;
    }
    next();
  });
}

export function createAdminBrandingRouter(db: DbClient, config: AppConfig): Router {
  const router = Router();
  const storage = createStorageDriver(config);

  router.use(requireAuth(db));
  router.use(requireCsrf(db));

  router.get('/', requirePermission(db, 'settings.read'), async (_req, res) => {
    try {
      const branding = await getBrandingState(db);
      if (!branding) {
        res.status(404).json({ error: { code: 'SETTINGS_NOT_FOUND', message: 'Pengaturan sekolah belum tersedia.' } });
        return;
      }
      res.json({ branding });
    } catch (error) {
      console.error('[ZENPRO BRANDING] Fetch failed:', error);
      res.status(500).json({ error: { code: 'BRANDING_FETCH_ERROR', message: 'Gagal memuat konfigurasi logo & favicon.' } });
    }
  });

  // Upload new school logo (PNG/JPG/WebP) + automatically generate square proportional PNG favicon
  router.post(
    '/logo',
    requirePermission(db, 'settings.update'),
    handleSingleFileUpload,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const file = req.file;
        if (!file) {
          res.status(400).json({ error: { code: 'FILE_REQUIRED', message: 'Lampirkan berkas gambar logo pada field "file".' } });
          return;
        }

        const validation = await validateBrandImage(file.buffer, file.originalname, file.mimetype);
        if (!validation.valid) {
          await writeAuditLog(db, {
            actorUserId: req.auth!.user.id,
            actorEmail: req.auth!.user.email,
            action: 'school.logo.upload_rejected',
            entityType: 'school_settings',
            status: 'DENIED',
            ...extractRequestMeta(req),
            metadata: { filename: file.originalname, reason: validation.reason },
          });
          res.status(400).json({ error: { code: 'INVALID_IMAGE', message: validation.reason } });
          return;
        }

        const faviconBuffer = await generateSquareFaviconPng(file.buffer, 128);

        const branding = await db.transaction(async (tx) => {
          const schoolRes = await tx.query<{ id: string; use_custom_favicon: boolean }>(
            'SELECT id, use_custom_favicon FROM school_settings ORDER BY created_at ASC LIMIT 1'
          );
          if (schoolRes.rows.length === 0) {
            throw new Error('SCHOOL_SETTINGS_MISSING');
          }
          const school = schoolRes.rows[0];

          const logoAsset = await savePublicBrandAsset(tx, storage, {
            buffer: file.buffer,
            originalFilename: validation.safeOriginalFilename,
            mimeType: validation.detectedMime,
            extension: validation.extension,
            width: validation.width,
            height: validation.height,
            altTextId: 'Logo Resmi Sekolah',
            altTextEn: 'Official School Logo',
            uploadedById: req.auth!.user.id,
          });

          const autoFaviconAsset = await savePublicBrandAsset(tx, storage, {
            buffer: faviconBuffer,
            originalFilename: 'auto-favicon.png',
            mimeType: 'image/png',
            extension: '.png',
            width: 128,
            height: 128,
            altTextId: 'Favicon Otomatis Sekolah',
            altTextEn: 'Auto-Generated School Favicon',
            uploadedById: req.auth!.user.id,
          });

          await tx.query(
            `UPDATE school_settings
             SET logo_asset_id = $1,
                 auto_favicon_asset_id = $2,
                 favicon_asset_id = CASE WHEN use_custom_favicon THEN favicon_asset_id ELSE $2 END,
                 updated_at = NOW()
             WHERE id = $3`,
            [logoAsset.id, autoFaviconAsset.id, school.id]
          );

          await writeAuditLog(tx, {
            actorUserId: req.auth!.user.id,
            actorEmail: req.auth!.user.email,
            action: 'school.logo.upload',
            entityType: 'school_settings',
            entityId: school.id,
            status: 'SUCCESS',
            ...extractRequestMeta(req),
            metadata: {
              logoAssetId: logoAsset.id,
              autoFaviconAssetId: autoFaviconAsset.id,
              mimeType: validation.detectedMime,
              width: validation.width,
              height: validation.height,
            },
          });

          return getBrandingState(tx);
        });

        res.status(201).json({ branding });
      } catch (error) {
        console.error('[ZENPRO BRANDING] Logo upload failed:', error);
        res.status(500).json({ error: { code: 'LOGO_UPLOAD_ERROR', message: 'Gagal menyimpan logo sekolah dan membuat favicon otomatis.' } });
      }
    }
  );

  // Select existing public image from Media Library as school logo + auto-generate square PNG favicon
  router.put('/logo/select', requirePermission(db, 'settings.update'), async (req: AuthenticatedRequest, res) => {
    const parsed = selectLogoSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'ID media tidak valid.' },
      });
      return;
    }

    try {
      const mediaRes = await db.query<{
        id: string;
        visibility: string;
        mime_type: string;
        storage_key: string;
        original_filename: string;
      }>(
        `SELECT id, visibility, mime_type, storage_key, original_filename
         FROM media_assets
         WHERE id = $1 AND deleted_at IS NULL`,
        [parsed.data.mediaAssetId]
      );

      if (mediaRes.rows.length === 0) {
        res.status(404).json({ error: { code: 'MEDIA_NOT_FOUND', message: 'Media tidak ditemukan di Media Library.' } });
        return;
      }

      const media = mediaRes.rows[0];
      if (media.visibility !== 'PUBLIC') {
        res.status(400).json({ error: { code: 'MEDIA_NOT_PUBLIC', message: 'Logo sekolah harus menggunakan media berstatus PUBLIC.' } });
        return;
      }

      const rawBytes = await storage.read(media.storage_key);
      const validation = await validateBrandImage(rawBytes, media.original_filename, media.mime_type);
      if (!validation.valid) {
        res.status(400).json({ error: { code: 'INVALID_IMAGE', message: validation.reason } });
        return;
      }

      const faviconBuffer = await generateSquareFaviconPng(rawBytes, 128);

      const branding = await db.transaction(async (tx) => {
        const schoolRes = await tx.query<{ id: string }>(
          'SELECT id FROM school_settings ORDER BY created_at ASC LIMIT 1'
        );
        if (schoolRes.rows.length === 0) throw new Error('SCHOOL_SETTINGS_MISSING');
        const schoolId = schoolRes.rows[0].id;

        const autoFaviconAsset = await savePublicBrandAsset(tx, storage, {
          buffer: faviconBuffer,
          originalFilename: 'auto-favicon.png',
          mimeType: 'image/png',
          extension: '.png',
          width: 128,
          height: 128,
          altTextId: 'Favicon Otomatis Sekolah',
          altTextEn: 'Auto-Generated School Favicon',
          uploadedById: req.auth!.user.id,
        });

        await tx.query(
          `UPDATE school_settings
           SET logo_asset_id = $1,
               auto_favicon_asset_id = $2,
               favicon_asset_id = CASE WHEN use_custom_favicon THEN favicon_asset_id ELSE $2 END,
               updated_at = NOW()
           WHERE id = $3`,
          [media.id, autoFaviconAsset.id, schoolId]
        );

        await writeAuditLog(tx, {
          actorUserId: req.auth!.user.id,
          actorEmail: req.auth!.user.email,
          action: 'school.logo.select_library',
          entityType: 'school_settings',
          entityId: schoolId,
          status: 'SUCCESS',
          ...extractRequestMeta(req),
          metadata: { logoAssetId: media.id, autoFaviconAssetId: autoFaviconAsset.id },
        });

        return getBrandingState(tx);
      });

      res.json({ branding });
    } catch (error) {
      console.error('[ZENPRO BRANDING] Select logo failed:', error);
      res.status(500).json({ error: { code: 'LOGO_SELECT_ERROR', message: 'Gagal menerapkan logo dari Media Library.' } });
    }
  });

  // Reset / clear school logo
  router.delete('/logo', requirePermission(db, 'settings.update'), async (req: AuthenticatedRequest, res) => {
    try {
      const branding = await db.transaction(async (tx) => {
        const schoolRes = await tx.query<{ id: string; use_custom_favicon: boolean; custom_favicon_asset_id: string | null }>(
          'SELECT id, use_custom_favicon, custom_favicon_asset_id FROM school_settings ORDER BY created_at ASC LIMIT 1'
        );
        if (schoolRes.rows.length === 0) throw new Error('SCHOOL_SETTINGS_MISSING');
        const school = schoolRes.rows[0];

        const nextFavicon = school.use_custom_favicon ? school.custom_favicon_asset_id : null;
        await tx.query(
          `UPDATE school_settings
           SET logo_asset_id = NULL,
               auto_favicon_asset_id = NULL,
               favicon_asset_id = $1,
               updated_at = NOW()
           WHERE id = $2`,
          [nextFavicon, school.id]
        );

        await writeAuditLog(tx, {
          actorUserId: req.auth!.user.id,
          actorEmail: req.auth!.user.email,
          action: 'school.logo.reset',
          entityType: 'school_settings',
          entityId: school.id,
          status: 'SUCCESS',
          ...extractRequestMeta(req),
          metadata: { keptCustomFavicon: Boolean(nextFavicon) },
        });

        return getBrandingState(tx);
      });

      res.json({ branding });
    } catch (error) {
      console.error('[ZENPRO BRANDING] Reset logo failed:', error);
      res.status(500).json({ error: { code: 'LOGO_RESET_ERROR', message: 'Gagal menghapus logo sekolah.' } });
    }
  });

  // Upload custom favicon (optional override)
  router.post(
    '/favicon/custom',
    requirePermission(db, 'settings.update'),
    handleSingleFileUpload,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const file = req.file;
        if (!file) {
          res.status(400).json({ error: { code: 'FILE_REQUIRED', message: 'Lampirkan berkas gambar favicon pada field "file".' } });
          return;
        }

        const validation = await validateBrandImage(file.buffer, file.originalname, file.mimetype);
        if (!validation.valid) {
          res.status(400).json({ error: { code: 'INVALID_IMAGE', message: validation.reason } });
          return;
        }

        const squareFavicon = await generateSquareFaviconPng(file.buffer, 128);

        const branding = await db.transaction(async (tx) => {
          const schoolRes = await tx.query<{ id: string }>(
            'SELECT id FROM school_settings ORDER BY created_at ASC LIMIT 1'
          );
          if (schoolRes.rows.length === 0) throw new Error('SCHOOL_SETTINGS_MISSING');
          const schoolId = schoolRes.rows[0].id;

          const customAsset = await savePublicBrandAsset(tx, storage, {
            buffer: squareFavicon,
            originalFilename: `custom-favicon-${validation.safeOriginalFilename.replace(/\.[^.]+$/, '')}.png`,
            mimeType: 'image/png',
            extension: '.png',
            width: 128,
            height: 128,
            altTextId: 'Favicon Kustom Sekolah',
            altTextEn: 'Custom School Favicon',
            uploadedById: req.auth!.user.id,
          });

          await tx.query(
            `UPDATE school_settings
             SET custom_favicon_asset_id = $1,
                 favicon_asset_id = $1,
                 use_custom_favicon = TRUE,
                 updated_at = NOW()
             WHERE id = $2`,
            [customAsset.id, schoolId]
          );

          await writeAuditLog(tx, {
            actorUserId: req.auth!.user.id,
            actorEmail: req.auth!.user.email,
            action: 'school.favicon.upload_custom',
            entityType: 'school_settings',
            entityId: schoolId,
            status: 'SUCCESS',
            ...extractRequestMeta(req),
            metadata: { customFaviconAssetId: customAsset.id },
          });

          return getBrandingState(tx);
        });

        res.status(201).json({ branding });
      } catch (error) {
        console.error('[ZENPRO BRANDING] Custom favicon upload failed:', error);
        res.status(500).json({ error: { code: 'FAVICON_UPLOAD_ERROR', message: 'Gagal menyimpan favicon kustom.' } });
      }
    }
  );

  // Revert back to auto-generated favicon from school logo
  router.delete('/favicon/custom', requirePermission(db, 'settings.update'), async (req: AuthenticatedRequest, res) => {
    try {
      const branding = await db.transaction(async (tx) => {
        const schoolRes = await tx.query<{ id: string; auto_favicon_asset_id: string | null }>(
          'SELECT id, auto_favicon_asset_id FROM school_settings ORDER BY created_at ASC LIMIT 1'
        );
        if (schoolRes.rows.length === 0) throw new Error('SCHOOL_SETTINGS_MISSING');
        const school = schoolRes.rows[0];

        await tx.query(
          `UPDATE school_settings
           SET custom_favicon_asset_id = NULL,
               use_custom_favicon = FALSE,
               favicon_asset_id = $1,
               updated_at = NOW()
           WHERE id = $2`,
          [school.auto_favicon_asset_id, school.id]
        );

        await writeAuditLog(tx, {
          actorUserId: req.auth!.user.id,
          actorEmail: req.auth!.user.email,
          action: 'school.favicon.revert_auto',
          entityType: 'school_settings',
          entityId: school.id,
          status: 'SUCCESS',
          ...extractRequestMeta(req),
          metadata: { autoFaviconAssetId: school.auto_favicon_asset_id },
        });

        return getBrandingState(tx);
      });

      res.json({ branding });
    } catch (error) {
      console.error('[ZENPRO BRANDING] Revert favicon failed:', error);
      res.status(500).json({ error: { code: 'FAVICON_REVERT_ERROR', message: 'Gagal mengembalikan favicon otomatis.' } });
    }
  });

  return router;
}
