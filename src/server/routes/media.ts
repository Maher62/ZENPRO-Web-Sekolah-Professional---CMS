import crypto from 'node:crypto';
import path from 'node:path';
import { Router, type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { z } from 'zod';
import type { MediaAssetItem } from '../../shared/cmsTypes';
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
import { checkMediaAssetReferences } from '../services/brandingService';
import {
  buildStorageKey,
  getPublicMediaUrl,
  LocalStorageDriver,
  sanitizeOriginalFilename,
  validateUploadedFile,
} from '../storage/storageDriver';

const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
});

const patchMediaSchema = z.object({
  originalFilename: z.string().trim().min(1).max(200).optional(),
  altTextId: z.string().trim().max(255).nullable().optional(),
  altTextEn: z.string().trim().max(255).nullable().optional(),
  visibility: z.enum(['PUBLIC', 'PRIVATE']).optional(),
});

interface MediaRow {
  id: string;
  storage_driver: string;
  visibility: string;
  original_filename: string;
  storage_key: string;
  mime_type: string;
  size_bytes: string | number;
  checksum_sha256: string | null;
  alt_text_id: string | null;
  alt_text_en: string | null;
  created_at: Date | string;
}

function mapMediaRow(row: MediaRow): MediaAssetItem {
  const vis: 'PUBLIC' | 'PRIVATE' = row.visibility === 'PRIVATE' ? 'PRIVATE' : 'PUBLIC';
  return {
    id: row.id,
    storageDriver: row.storage_driver,
    visibility: vis,
    originalFilename: row.original_filename,
    mimeType: row.mime_type,
    sizeBytes: Number(row.size_bytes),
    checksumSha256: row.checksum_sha256,
    altTextId: row.alt_text_id,
    altTextEn: row.alt_text_en,
    publicUrl: getPublicMediaUrl(row.id, vis),
    createdAt: new Date(row.created_at).toISOString(),
  };
}

export function createPublicMediaRouter(db: DbClient, config: AppConfig): Router {
  const router = Router();
  const storage = new LocalStorageDriver(config.storageLocalRoot);

  router.get('/public/:id', async (req, res) => {
    try {
      const id = String(req.params.id || '').trim();
      if (!/^[0-9a-f-]{36}$/i.test(id)) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Media asset not found.' } });
        return;
      }

      const found = await db.query<{
        storage_key: string;
        mime_type: string;
        original_filename: string;
      }>(
        `SELECT storage_key, mime_type, original_filename
         FROM media_assets
         WHERE id = $1 AND visibility = 'PUBLIC' AND deleted_at IS NULL`,
        [id]
      );

      if (found.rows.length === 0) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Public media asset not found.' } });
        return;
      }

      const asset = found.rows[0];
      const buffer = await storage.read(asset.storage_key);
      const safeDownloadName = sanitizeOriginalFilename(asset.original_filename).replace(/"/g, '');
      res.setHeader('Content-Type', asset.mime_type);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.setHeader(
        'Content-Disposition',
        asset.mime_type.startsWith('image/')
          ? `inline; filename="${safeDownloadName}"`
          : `attachment; filename="${safeDownloadName}"`
      );
      res.send(buffer);
    } catch (error: unknown) {
      if ((error as NodeJS.ErrnoException)?.code === 'ENOENT') {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Stored file missing.' } });
        return;
      }
      console.error('[ZENPRO MEDIA] Failed to serve public asset:', error);
      res.status(500).json({ error: { code: 'MEDIA_SERVE_ERROR', message: 'Unable to load media file.' } });
    }
  });

  return router;
}

export function createAdminMediaRouter(db: DbClient, config: AppConfig): Router {
  const router = Router();
  const storage = new LocalStorageDriver(config.storageLocalRoot);

  router.use(requireAuth(db));
  router.use(requireCsrf(db));

  router.get('/', requirePermission(db, 'media.read'), async (req, res) => {
    try {
      const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
      const visibility = typeof req.query.visibility === 'string' ? req.query.visibility.trim().toUpperCase() : '';
      const typeFilter = typeof req.query.type === 'string' ? req.query.type.trim().toLowerCase() : '';

      const where: string[] = ['deleted_at IS NULL'];
      const params: unknown[] = [];

      if (visibility === 'PUBLIC' || visibility === 'PRIVATE') {
        params.push(visibility);
        where.push(`visibility = $${params.length}`);
      }
      if (typeFilter === 'image') {
        where.push(`mime_type LIKE 'image/%'`);
      } else if (typeFilter === 'document') {
        where.push(`mime_type NOT LIKE 'image/%'`);
      }
      if (search) {
        params.push(`%${search}%`);
        const idx = params.length;
        where.push(
          `(original_filename ILIKE $${idx} OR COALESCE(alt_text_id, '') ILIKE $${idx} OR COALESCE(alt_text_en, '') ILIKE $${idx})`
        );
      }

      const rows = await db.query<MediaRow>(
        `SELECT id, storage_driver, visibility, original_filename, storage_key,
                mime_type, size_bytes, checksum_sha256, alt_text_id, alt_text_en, created_at
         FROM media_assets
         WHERE ${where.join(' AND ')}
         ORDER BY created_at DESC
         LIMIT 200`,
        params
      );

      res.json({ items: rows.rows.map(mapMediaRow) });
    } catch (error) {
      console.error('[ZENPRO MEDIA] List media failed:', error);
      res.status(500).json({ error: { code: 'MEDIA_LIST_ERROR', message: 'Failed to load media library.' } });
    }
  });

  router.get('/:id/download', requirePermission(db, 'media.read'), async (req, res) => {
    try {
      const id = String(req.params.id || '').trim();
      const found = await db.query<{
        storage_key: string;
        mime_type: string;
        original_filename: string;
      }>(
        `SELECT storage_key, mime_type, original_filename
         FROM media_assets
         WHERE id = $1 AND deleted_at IS NULL`,
        [id]
      );
      if (found.rows.length === 0) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Media asset not found.' } });
        return;
      }
      const asset = found.rows[0];
      const buffer = await storage.read(asset.storage_key);
      const safeName = sanitizeOriginalFilename(asset.original_filename).replace(/"/g, '');
      res.setHeader('Content-Type', asset.mime_type);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Disposition', `inline; filename="${safeName}"`);
      res.send(buffer);
    } catch (error) {
      console.error('[ZENPRO MEDIA] Admin download failed:', error);
      res.status(500).json({ error: { code: 'MEDIA_DOWNLOAD_ERROR', message: 'Failed to read media asset.' } });
    }
  });

  router.post(
    '/upload',
    requirePermission(db, 'media.upload'),
    (req: Request, res: Response, next: NextFunction) => {
      uploadMiddleware.single('file')(req, res, (err: unknown) => {
        if (err) {
          const message =
            err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE'
              ? 'File exceeds 10 MB upload limit.'
              : 'Invalid multipart upload request.';
          res.status(400).json({ error: { code: 'UPLOAD_ERROR', message } });
          return;
        }
        next();
      });
    },
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const file = req.file;
        if (!file) {
          res.status(400).json({
            error: { code: 'FILE_REQUIRED', message: 'Please attach a file in the "file" field.' },
          });
          return;
        }

        const validation = validateUploadedFile(file.buffer, file.originalname, file.mimetype);
        if (!validation.valid) {
          await writeAuditLog(db, {
            actorUserId: req.auth!.user.id,
            actorEmail: req.auth!.user.email,
            action: 'media.upload.rejected',
            entityType: 'media_asset',
            status: 'DENIED',
            ...extractRequestMeta(req),
            metadata: {
              filename: file.originalname,
              claimedMime: file.mimetype,
              reason: validation.reason,
            },
          });
          res.status(400).json({
            error: { code: 'INVALID_FILE_TYPE', message: validation.reason },
          });
          return;
        }

        const rawVisibility = typeof req.body?.visibility === 'string' ? req.body.visibility.toUpperCase() : 'PUBLIC';
        const visibility: 'PUBLIC' | 'PRIVATE' = rawVisibility === 'PRIVATE' ? 'PRIVATE' : 'PUBLIC';
        const altTextId =
          typeof req.body?.altTextId === 'string' && req.body.altTextId.trim()
            ? req.body.altTextId.trim().slice(0, 255)
            : null;
        const altTextEn =
          typeof req.body?.altTextEn === 'string' && req.body.altTextEn.trim()
            ? req.body.altTextEn.trim().slice(0, 255)
            : null;

        const assetId = crypto.randomUUID();
        const storageKey = buildStorageKey(visibility, assetId, validation.extension);

        await storage.save(storageKey, file.buffer);

        const inserted = await db.query<MediaRow>(
          `INSERT INTO media_assets (
            id, storage_driver, visibility, original_filename, storage_key,
            mime_type, size_bytes, checksum_sha256, alt_text_id, alt_text_en, uploaded_by_id
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
          RETURNING id, storage_driver, visibility, original_filename, storage_key,
                    mime_type, size_bytes, checksum_sha256, alt_text_id, alt_text_en, created_at`,
          [
            assetId,
            storage.driverName,
            visibility,
            validation.safeOriginalFilename,
            storageKey,
            validation.detectedMime,
            file.buffer.length,
            validation.checksumSha256,
            altTextId,
            altTextEn,
            req.auth!.user.id,
          ]
        );

        await writeAuditLog(db, {
          actorUserId: req.auth!.user.id,
          actorEmail: req.auth!.user.email,
          action: 'media.upload',
          entityType: 'media_asset',
          entityId: assetId,
          status: 'SUCCESS',
          ...extractRequestMeta(req),
          metadata: {
            visibility,
            mimeType: validation.detectedMime,
            sizeBytes: file.buffer.length,
          },
        });

        res.status(201).json({ item: mapMediaRow(inserted.rows[0]) });
      } catch (error) {
        console.error('[ZENPRO MEDIA] Upload failed:', error);
        res.status(500).json({ error: { code: 'MEDIA_UPLOAD_ERROR', message: 'Failed to store uploaded file.' } });
      }
    }
  );

  router.patch('/:id', requirePermission(db, 'media.upload'), async (req: AuthenticatedRequest, res) => {
    const parsed = patchMediaSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: parsed.error.issues[0]?.message || 'Invalid media metadata update.',
        },
      });
      return;
    }

    try {
      const id = String(req.params.id || '').trim();
      const existingRes = await db.query<MediaRow>(
        `SELECT id, storage_driver, visibility, original_filename, storage_key,
                mime_type, size_bytes, checksum_sha256, alt_text_id, alt_text_en, created_at
         FROM media_assets
         WHERE id = $1 AND deleted_at IS NULL`,
        [id]
      );
      if (existingRes.rows.length === 0) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Media asset not found.' } });
        return;
      }

      const existing = existingRes.rows[0];
      const nextFilename = parsed.data.originalFilename
        ? sanitizeOriginalFilename(parsed.data.originalFilename)
        : existing.original_filename;
      const nextAltId = parsed.data.altTextId !== undefined ? parsed.data.altTextId : existing.alt_text_id;
      const nextAltEn = parsed.data.altTextEn !== undefined ? parsed.data.altTextEn : existing.alt_text_en;
      const nextVisibility: 'PUBLIC' | 'PRIVATE' =
        parsed.data.visibility ?? (existing.visibility === 'PRIVATE' ? 'PRIVATE' : 'PUBLIC');

      let nextStorageKey = existing.storage_key;
      if (nextVisibility !== existing.visibility) {
        const ext = path.extname(existing.storage_key) || '.bin';
        const targetKey = buildStorageKey(nextVisibility, existing.id, ext);
        const bytes = await storage.read(existing.storage_key);
        await storage.save(targetKey, bytes);
        await storage.remove(existing.storage_key);
        nextStorageKey = targetKey;
      }

      const updated = await db.query<MediaRow>(
        `UPDATE media_assets
         SET original_filename = $1,
             alt_text_id = $2,
             alt_text_en = $3,
             visibility = $4,
             storage_key = $5,
             updated_at = NOW()
         WHERE id = $6
         RETURNING id, storage_driver, visibility, original_filename, storage_key,
                   mime_type, size_bytes, checksum_sha256, alt_text_id, alt_text_en, created_at`,
        [nextFilename, nextAltId, nextAltEn, nextVisibility, nextStorageKey, id]
      );

      await writeAuditLog(db, {
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        action: 'media.update',
        entityType: 'media_asset',
        entityId: id,
        status: 'SUCCESS',
        ...extractRequestMeta(req),
        metadata: { originalFilename: nextFilename, visibility: nextVisibility },
      });

      res.json({ item: mapMediaRow(updated.rows[0]) });
    } catch (error) {
      console.error('[ZENPRO MEDIA] Patch failed:', error);
      res.status(500).json({ error: { code: 'MEDIA_UPDATE_ERROR', message: 'Failed to update media asset.' } });
    }
  });

  router.delete('/:id', requirePermission(db, 'media.delete'), async (req: AuthenticatedRequest, res) => {
    try {
      const id = String(req.params.id || '').trim();
      const existing = await db.query<{ storage_key: string; original_filename: string }>(
        'SELECT storage_key, original_filename FROM media_assets WHERE id = $1 AND deleted_at IS NULL',
        [id]
      );
      if (existing.rows.length === 0) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Media asset not found.' } });
        return;
      }

      const refCheck = await checkMediaAssetReferences(db, id);
      if (refCheck.inUse) {
        res.status(409).json({
          error: {
            code: 'MEDIA_IN_USE',
            message: `Media tidak dapat dihapus karena masih digunakan pada: ${refCheck.usages.join(', ')}. Lepaskan penggunaannya terlebih dahulu.`,
            usages: refCheck.usages,
          },
        });
        return;
      }

      await db.query('UPDATE media_assets SET deleted_at = NOW(), updated_at = NOW() WHERE id = $1', [id]);
      await storage.remove(existing.rows[0].storage_key);

      await writeAuditLog(db, {
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        action: 'media.delete',
        entityType: 'media_asset',
        entityId: id,
        status: 'SUCCESS',
        ...extractRequestMeta(req),
        metadata: { originalFilename: existing.rows[0].original_filename },
      });

      res.json({ ok: true });
    } catch (error) {
      console.error('[ZENPRO MEDIA] Delete failed:', error);
      res.status(500).json({ error: { code: 'MEDIA_DELETE_ERROR', message: 'Failed to delete media asset.' } });
    }
  });

  return router;
}
