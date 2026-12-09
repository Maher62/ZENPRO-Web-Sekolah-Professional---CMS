import crypto from 'node:crypto';
import sharp from 'sharp';
import type { BrandingStateResponse } from '../../shared/phase101Types';
import type { DbExecutor } from '../db/client';
import {
  buildStorageKey,
  getPublicMediaUrl,
  sanitizeOriginalFilename,
  validateUploadedFile,
  type StorageDriver,
} from '../storage/storageDriver';

const ALLOWED_BRAND_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_BRAND_BYTES = 5 * 1024 * 1024; // 5 MB

export type BrandImageValidation =
  | {
      valid: true;
      detectedMime: string;
      extension: string;
      safeOriginalFilename: string;
      checksumSha256: string;
      width: number | null;
      height: number | null;
    }
  | {
      valid: false;
      reason: string;
    };

export async function validateBrandImage(
  buffer: Buffer,
  originalFilename: string,
  claimedMime?: string
): Promise<BrandImageValidation> {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    return { valid: false, reason: 'Berkas gambar kosong atau tidak terbaca.' };
  }
  if (buffer.length > MAX_BRAND_BYTES) {
    return { valid: false, reason: 'Ukuran gambar logo/favicon maksimal 5 MB.' };
  }

  const baseCheck = validateUploadedFile(buffer, originalFilename, claimedMime);
  if (!baseCheck.valid) {
    return { valid: false, reason: baseCheck.reason };
  }

  if (!ALLOWED_BRAND_MIMES.has(baseCheck.detectedMime)) {
    return {
      valid: false,
      reason: 'Format gambar harus PNG, JPG/JPEG, atau WebP asli (SVG dan PDF tidak diizinkan).',
    };
  }

  try {
    const metadata = await sharp(buffer).metadata();
    if (!metadata.width || !metadata.height) {
      return { valid: false, reason: 'Dimensi gambar tidak dapat dibaca atau berkas rusak.' };
    }
    return {
      valid: true,
      detectedMime: baseCheck.detectedMime,
      extension: baseCheck.extension,
      safeOriginalFilename: baseCheck.safeOriginalFilename,
      checksumSha256: baseCheck.checksumSha256,
      width: metadata.width,
      height: metadata.height,
    };
  } catch {
    return { valid: false, reason: 'Berkas gambar tidak valid atau korup.' };
  }
}

/**
 * Generates a proportional 128x128 square PNG favicon with transparent padding
 * so horizontal or vertical school logos never stretch or distort.
 */
export async function generateSquareFaviconPng(sourceBuffer: Buffer, size = 128): Promise<Buffer> {
  const paddedSize = Math.max(32, Math.min(256, size));
  return sharp(sourceBuffer)
    .rotate()
    .resize(paddedSize, paddedSize, {
      fit: 'contain',
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .png({ compressionLevel: 9 })
    .toBuffer();
}

export async function savePublicBrandAsset(
  db: DbExecutor,
  storage: StorageDriver,
  input: {
    buffer: Buffer;
    originalFilename: string;
    mimeType: string;
    extension: string;
    width?: number | null;
    height?: number | null;
    altTextId: string;
    altTextEn: string;
    uploadedById: string;
  }
): Promise<{ id: string; publicUrl: string }> {
  const assetId = crypto.randomUUID();
  const storageKey = buildStorageKey('PUBLIC', assetId, input.extension);
  const checksumSha256 = crypto.createHash('sha256').update(input.buffer).digest('hex');

  await storage.save(storageKey, input.buffer);

  await db.query(
    `INSERT INTO media_assets (
      id, storage_driver, visibility, original_filename, storage_key,
      mime_type, size_bytes, width, height, checksum_sha256,
      alt_text_id, alt_text_en, uploaded_by_id
    ) VALUES ($1, $2, 'PUBLIC', $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
    [
      assetId,
      storage.driverName,
      sanitizeOriginalFilename(input.originalFilename),
      storageKey,
      input.mimeType,
      input.buffer.length,
      input.width ?? null,
      input.height ?? null,
      checksumSha256,
      input.altTextId.slice(0, 255),
      input.altTextEn.slice(0, 255),
      input.uploadedById,
    ]
  );

  return {
    id: assetId,
    publicUrl: getPublicMediaUrl(assetId, 'PUBLIC') || `/api/v1/media/public/${assetId}`,
  };
}

export function buildVersionedMediaUrl(assetId: string | null, versionToken: string): string | null {
  if (!assetId) return null;
  const base = getPublicMediaUrl(assetId, 'PUBLIC');
  if (!base) return null;
  return `${base}?v=${encodeURIComponent(versionToken)}`;
}

export async function getBrandingState(db: DbExecutor): Promise<BrandingStateResponse | null> {
  const res = await db.query<{
    logo_asset_id: string | null;
    favicon_asset_id: string | null;
    auto_favicon_asset_id: string | null;
    custom_favicon_asset_id: string | null;
    use_custom_favicon: boolean;
    updated_at: Date | string;
  }>(
    `SELECT logo_asset_id, favicon_asset_id, auto_favicon_asset_id,
            custom_favicon_asset_id, use_custom_favicon, updated_at
     FROM school_settings
     ORDER BY created_at ASC
     LIMIT 1`
  );
  if (res.rows.length === 0) return null;

  const row = res.rows[0];
  const brandingVersion = String(new Date(row.updated_at).getTime());

  const effectiveFaviconId = row.use_custom_favicon
    ? row.custom_favicon_asset_id || row.favicon_asset_id
    : row.auto_favicon_asset_id || row.favicon_asset_id;

  return {
    logoAssetId: row.logo_asset_id,
    logoUrl: buildVersionedMediaUrl(row.logo_asset_id, brandingVersion),
    faviconAssetId: effectiveFaviconId,
    faviconUrl: buildVersionedMediaUrl(effectiveFaviconId, brandingVersion),
    autoFaviconAssetId: row.auto_favicon_asset_id,
    autoFaviconUrl: buildVersionedMediaUrl(row.auto_favicon_asset_id, brandingVersion),
    customFaviconAssetId: row.custom_favicon_asset_id,
    customFaviconUrl: buildVersionedMediaUrl(row.custom_favicon_asset_id, brandingVersion),
    useCustomFavicon: Boolean(row.use_custom_favicon),
    brandingVersion,
  };
}

export async function checkMediaAssetReferences(
  db: DbExecutor,
  assetId: string
): Promise<{ inUse: boolean; usages: string[] }> {
  const checks: Array<{ label: string; sql: string }> = [
    {
      label: 'Logo / Favicon Sekolah',
      sql: `SELECT COUNT(*)::text AS count FROM school_settings
            WHERE logo_asset_id = $1 OR favicon_asset_id = $1
               OR auto_favicon_asset_id = $1 OR custom_favicon_asset_id = $1`,
    },
    {
      label: 'Hero Carousel Slide',
      sql: `SELECT COUNT(*)::text AS count FROM hero_slides WHERE media_id = $1`,
    },
    {
      label: 'Berita / Artikel',
      sql: `SELECT COUNT(*)::text AS count FROM posts WHERE featured_media_id = $1 AND deleted_at IS NULL`,
    },
    {
      label: 'Sambutan / Profil Sekolah',
      sql: `SELECT COUNT(*)::text AS count FROM school_profiles WHERE media_id = $1`,
    },
    {
      label: 'Fasilitas Sekolah',
      sql: `SELECT COUNT(*)::text AS count FROM school_facilities WHERE media_id = $1 AND deleted_at IS NULL`,
    },
    {
      label: 'Prestasi Sekolah',
      sql: `SELECT COUNT(*)::text AS count FROM school_achievements WHERE media_id = $1 AND deleted_at IS NULL`,
    },
    {
      label: 'Foto GTK / Staf',
      sql: `SELECT COUNT(*)::text AS count FROM staff_profiles WHERE photo_media_id = $1 AND deleted_at IS NULL`,
    },
    {
      label: 'Chapters & Memories Alumni',
      sql: `SELECT COUNT(*)::text AS count FROM alumni_memories WHERE photo_media_id = $1 AND deleted_at IS NULL`,
    },
    {
      label: 'Program Keahlian',
      sql: `SELECT COUNT(*)::text AS count FROM study_programs WHERE cover_media_id = $1 AND deleted_at IS NULL`,
    },
    {
      label: 'Galeri Foto',
      sql: `SELECT COUNT(*)::text AS count
            FROM gallery_items gi
            JOIN galleries g ON g.id = gi.gallery_id
            WHERE gi.media_id = $1 AND g.deleted_at IS NULL`,
    },
    {
      label: 'Pusat Download',
      sql: `SELECT COUNT(*)::text AS count FROM download_documents WHERE media_asset_id = $1 AND deleted_at IS NULL`,
    },
  ];

  const usages: string[] = [];
  for (const check of checks) {
    const r = await db.query<{ count: string }>(check.sql, [assetId]);
    if (Number.parseInt(r.rows[0]?.count || '0', 10) > 0) {
      usages.push(check.label);
    }
  }

  return { inUse: usages.length > 0, usages };
}
