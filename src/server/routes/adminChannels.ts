import { Router } from 'express';
import { z } from 'zod';
import type { DbClient } from '../db/client';
import {
  extractRequestMeta,
  requireAuth,
  requireCsrf,
  requirePermission,
  type AuthenticatedRequest,
} from '../middleware/auth';
import { buildWhatsAppUrl, normalizeWhatsAppDigits } from '../security/crypto';
import { writeAuditLog } from '../services/auditService';

const whatsappUpdateSchema = z.object({
  labelId: z.string().trim().min(2).max(120).optional(),
  labelEn: z.string().trim().min(2).max(120).optional(),
  phoneNumberE164: z
    .string()
    .trim()
    .max(24)
    .nullable()
    .optional()
    .transform((v) => (v === '' ? null : v ?? null)),
  defaultMessageId: z
    .string()
    .trim()
    .max(400)
    .nullable()
    .optional()
    .transform((v) => (v === '' ? null : v ?? null)),
  defaultMessageEn: z
    .string()
    .trim()
    .max(400)
    .nullable()
    .optional()
    .transform((v) => (v === '' ? null : v ?? null)),
  isActive: z.boolean(),
});

const socialUpdateSchema = z.object({
  label: z.string().trim().min(2).max(100),
  url: z
    .union([
      z
        .string()
        .trim()
        .url('URL harus diawali https:// atau http://')
        .refine((u) => /^https?:\/\//i.test(u), 'Hanya protokol http:// atau https:// yang diizinkan.'),
      z.literal(''),
      z.null(),
    ])
    .optional()
    .transform((v) => (v === '' ? null : v ?? null)),
  isVisible: z.boolean(),
});

const mapUpdateSchema = z.object({
  latitude: z.number().min(-90).max(90).nullable(),
  longitude: z.number().min(-180).max(180).nullable(),
});

export function createAdminChannelsRouter(db: DbClient): Router {
  const router = Router();
  router.use(requireAuth(db));
  router.use(requireCsrf(db));

  router.get(
    '/',
    requirePermission(db, 'settings.read'),
    async (_req: AuthenticatedRequest, res) => {
      try {
        const [waRes, socialRes, schoolRes] = await Promise.all([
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
             ORDER BY sort_order ASC, platform ASC`
          ),
          db.query<{ map_latitude: string | number | null; map_longitude: string | number | null }>(
            'SELECT map_latitude, map_longitude FROM school_settings ORDER BY created_at ASC LIMIT 1'
          ),
        ]);

        const mapRow = schoolRes.rows[0];
        res.json({
          whatsapp: waRes.rows.map((r) => ({
            id: r.id,
            channelCode: r.channel_code,
            labelId: r.label_id,
            labelEn: r.label_en,
            label: r.label_id,
            phoneNumberE164: r.phone_number_e164,
            defaultMessageId: r.default_message_id,
            defaultMessageEn: r.default_message_en,
            defaultMessage: r.default_message_id,
            isActive: r.is_active,
            waUrl: r.is_active ? buildWhatsAppUrl(r.phone_number_e164, r.default_message_id) : null,
          })),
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
        });
      } catch (error) {
        console.error('[ZENPRO CHANNELS] Failed to load channel settings:', error);
        res.status(500).json({
          error: { code: 'CHANNELS_READ_ERROR', message: 'Gagal memuat konfigurasi saluran komunikasi.' },
        });
      }
    }
  );

  router.put(
    '/whatsapp/:channelCode',
    requirePermission(db, 'settings.update'),
    async (req: AuthenticatedRequest, res) => {
      const channelCode = String(req.params.channelCode || '').toUpperCase();
      if (!['GENERAL', 'PPDB', 'ADMINISTRATION'].includes(channelCode)) {
        res.status(400).json({
          error: { code: 'INVALID_CHANNEL', message: 'Kode saluran WhatsApp tidak valid.' },
        });
        return;
      }

      const parsed = whatsappUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: {
            code: 'VALIDATION_ERROR',
            message: parsed.error.issues[0]?.message || 'Data saluran WhatsApp tidak valid.',
          },
        });
        return;
      }

      const d = parsed.data;
      const digits = d.phoneNumberE164 ? normalizeWhatsAppDigits(d.phoneNumberE164) : null;
      if (d.phoneNumberE164 && !digits) {
        res.status(400).json({
          error: {
            code: 'INVALID_PHONE',
            message: 'Nomor WhatsApp harus menggunakan format internasional (10-15 digit, mis. 6281234567890).',
          },
        });
        return;
      }
      if (d.isActive && !digits) {
        res.status(400).json({
          error: {
            code: 'PHONE_REQUIRED_FOR_ACTIVE',
            message: 'Isi nomor WhatsApp resmi terlebih dahulu sebelum mengaktifkan saluran ini.',
          },
        });
        return;
      }

      const actor = req.auth!.user;
      const storedPhone = digits ? `+${digits}` : null;

      try {
        const updated = await db.query<{ id: string }>(
          `UPDATE whatsapp_settings
           SET label_id = COALESCE($1, label_id),
               label_en = COALESCE($2, label_en),
               phone_number_e164 = $3,
               default_message_id = COALESCE($4, default_message_id),
               default_message_en = COALESCE($5, default_message_en),
               is_active = $6,
               updated_at = NOW()
           WHERE channel_code = $7
           RETURNING id`,
          [
            d.labelId ?? null,
            d.labelEn ?? null,
            storedPhone,
            d.defaultMessageId,
            d.defaultMessageEn,
            d.isActive,
            channelCode,
          ]
        );

        if (updated.rows.length === 0) {
          res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Saluran WhatsApp tidak ditemukan.' } });
          return;
        }

        await writeAuditLog(db, {
          actorUserId: actor.id,
          actorEmail: actor.email,
          action: 'whatsapp_settings.update',
          entityType: 'whatsapp_settings',
          entityId: updated.rows[0].id,
          status: 'SUCCESS',
          ...extractRequestMeta(req),
          metadata: { channelCode, isActive: d.isActive, configured: Boolean(storedPhone) },
        });

        res.json({ ok: true, channelCode, isActive: d.isActive });
      } catch (error) {
        console.error('[ZENPRO CHANNELS] Failed to update WhatsApp channel:', error);
        res.status(500).json({
          error: { code: 'WHATSAPP_UPDATE_ERROR', message: 'Gagal memperbarui saluran WhatsApp.' },
        });
      }
    }
  );

  router.put(
    '/social/:platform',
    requirePermission(db, 'settings.update'),
    async (req: AuthenticatedRequest, res) => {
      const platform = String(req.params.platform || '').toUpperCase();
      if (!/^[A-Z0-9_]{2,32}$/.test(platform)) {
        res.status(400).json({ error: { code: 'INVALID_PLATFORM', message: 'Kode platform tidak valid.' } });
        return;
      }

      const parsed = socialUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: {
            code: 'VALIDATION_ERROR',
            message: parsed.error.issues[0]?.message || 'Data tautan media sosial tidak valid.',
          },
        });
        return;
      }

      const d = parsed.data;
      if (d.isVisible && !d.url) {
        res.status(400).json({
          error: {
            code: 'URL_REQUIRED_FOR_VISIBLE',
            message: 'Masukkan URL resmi media sosial terlebih dahulu sebelum menampilkannya ke publik.',
          },
        });
        return;
      }

      const actor = req.auth!.user;
      try {
        const updated = await db.query<{ id: string }>(
          `UPDATE social_media_links
           SET label = $1, url = $2, is_visible = $3, updated_at = NOW()
           WHERE platform = $4
           RETURNING id`,
          [d.label, d.url, d.isVisible, platform]
        );

        if (updated.rows.length === 0) {
          res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Platform media sosial tidak ditemukan.' } });
          return;
        }

        await writeAuditLog(db, {
          actorUserId: actor.id,
          actorEmail: actor.email,
          action: 'social_media_links.update',
          entityType: 'social_media_links',
          entityId: updated.rows[0].id,
          status: 'SUCCESS',
          ...extractRequestMeta(req),
          metadata: { platform, isVisible: d.isVisible, hasUrl: Boolean(d.url) },
        });

        res.json({ ok: true, platform, isVisible: d.isVisible });
      } catch (error) {
        console.error('[ZENPRO CHANNELS] Failed to update social link:', error);
        res.status(500).json({
          error: { code: 'SOCIAL_UPDATE_ERROR', message: 'Gagal menyimpan tautan media sosial.' },
        });
      }
    }
  );

  router.put(
    '/map',
    requirePermission(db, 'settings.update'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = mapUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Koordinat peta harus berupa angka lintang (-90..90) dan bujur (-180..180).',
          },
        });
        return;
      }

      const { latitude, longitude } = parsed.data;
      if ((latitude === null) !== (longitude === null)) {
        res.status(400).json({
          error: {
            code: 'INCOMPLETE_COORDINATES',
            message: 'Isi kedua koordinat lintang dan bujur, atau kosongkan keduanya.',
          },
        });
        return;
      }

      const actor = req.auth!.user;
      try {
        const schoolRes = await db.query<{ id: string }>(
          'SELECT id FROM school_settings ORDER BY created_at ASC LIMIT 1'
        );
        if (schoolRes.rows.length === 0) {
          res.status(404).json({ error: { code: 'NOT_FOUND', message: 'School settings not found.' } });
          return;
        }
        await db.query(
          'UPDATE school_settings SET map_latitude = $1, map_longitude = $2, updated_at = NOW() WHERE id = $3',
          [latitude, longitude, schoolRes.rows[0].id]
        );
        await writeAuditLog(db, {
          actorUserId: actor.id,
          actorEmail: actor.email,
          action: 'school_settings.map.update',
          entityType: 'school_settings',
          entityId: schoolRes.rows[0].id,
          status: 'SUCCESS',
          ...extractRequestMeta(req),
          metadata: { latitude, longitude },
        });
        res.json({ ok: true, latitude, longitude });
      } catch (error) {
        console.error('[ZENPRO CHANNELS] Map coordinate update failed:', error);
        res.status(500).json({
          error: { code: 'MAP_UPDATE_ERROR', message: 'Gagal menyimpan koordinat peta sekolah.' },
        });
      }
    }
  );

  return router;
}
