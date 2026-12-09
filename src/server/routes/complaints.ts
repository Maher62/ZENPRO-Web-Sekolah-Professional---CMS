import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import multer from 'multer';
import { z } from 'zod';
import type {
  AdminComplaintDetail,
  AdminComplaintListItem,
  ComplaintCategoryItem,
  ComplaintReceipt,
  ComplaintStatus,
  PublicComplaintTrackResult,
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
import { createRateLimiter } from '../middleware/rateLimit';
import { generateAccessCode, generateComplaintTicketCode } from '../security/crypto';
import { hasPermission } from '../security/rbac';
import { hashToken, timingSafeStringEqual } from '../security/token';
import { writeAuditLog } from '../services/auditService';
import {
  buildStorageKey,
  LocalStorageDriver,
  validateUploadedFile,
} from '../storage/storageDriver';

const ALLOWED_COMPLAINT_STATUSES = [
  'SUBMITTED',
  'IN_REVIEW',
  'IN_PROGRESS',
  'RESOLVED',
  'CLOSED',
] as const;

const ALLOWED_ATTACHMENT_MIMES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
]);

const uuidSchema = z.string().uuid('Format ID tidak valid.');

const submitComplaintSchema = z.object({
  categoryId: z.string().uuid('Kategori pengaduan wajib dipilih.'),
  subject: z.string().trim().min(5, 'Subjek minimal 5 karakter.').max(200),
  description: z.string().trim().min(15, 'Uraian pengaduan/aspirasi minimal 15 karakter.').max(5000),
  reporterName: z.string().trim().max(160).optional().nullable().transform((v) => (v ? v : null)),
  reporterContact: z.string().trim().max(180).optional().nullable().transform((v) => (v ? v : null)),
});

const trackComplaintSchema = z.object({
  ticketCode: z.string().trim().min(6).max(64),
  accessSecret: z.string().trim().min(6).max(32),
});

const reporterReplySchema = z.object({
  ticketCode: z.string().trim().min(6).max(64),
  accessSecret: z.string().trim().min(6).max(32),
  message: z.string().trim().min(2, 'Pesan balasan minimal 2 karakter.').max(3000),
});

const assignComplaintSchema = z.object({
  assignedToId: z.string().uuid().nullable(),
  note: z.string().trim().max(400).optional().default(''),
});

const updateComplaintStatusSchema = z.object({
  status: z.enum(ALLOWED_COMPLAINT_STATUSES),
  note: z.string().trim().max(500).optional().default(''),
});

const staffReplySchema = z.object({
  message: z.string().trim().min(2, 'Tanggapan minimal 2 karakter.').max(4000),
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
});

function parseLocale(raw: unknown): 'id' | 'en' {
  return String(raw || '').toLowerCase() === 'en' ? 'en' : 'id';
}

export function createPublicComplaintsRouter(db: DbClient, config: AppConfig): Router {
  const router = Router();
  const storage = new LocalStorageDriver(config.storageLocalRoot);

  const submitLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: config.nodeEnv === 'test' ? 100 : 15,
    keyPrefix: 'complaint-submit',
  });
  const trackLimiter = createRateLimiter({
    windowMs: 10 * 60 * 1000,
    maxRequests: config.nodeEnv === 'test' ? 100 : 30,
    keyPrefix: 'complaint-track',
  });

  router.get('/categories', async (req: Request, res: Response) => {
    const locale = parseLocale(req.query.locale);
    const rows = await db.query<{ id: string; slug: string; name_id: string; name_en: string }>(
      'SELECT id, slug, name_id, name_en FROM complaint_categories ORDER BY name_id ASC'
    );
    const items: Array<ComplaintCategoryItem & { name: string }> = rows.rows.map((r) => ({
      id: r.id,
      slug: r.slug,
      nameId: r.name_id,
      nameEn: r.name_en,
      name: locale === 'en' ? r.name_en || r.name_id : r.name_id,
    }));
    res.json({ items });
  });

  router.post('/', submitLimiter, async (req: Request, res: Response) => {
    const parsed = submitComplaintSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: parsed.error.issues[0]?.message || 'Formulir pengaduan belum lengkap.',
        },
      });
      return;
    }

    const d = parsed.data;
    try {
      const catCheck = await db.query<{ id: string }>(
        'SELECT id FROM complaint_categories WHERE id = $1',
        [d.categoryId]
      );
      if (catCheck.rows.length === 0) {
        res.status(400).json({ error: { code: 'INVALID_CATEGORY', message: 'Kategori pengaduan tidak ditemukan.' } });
        return;
      }

      const receipt = await db.transaction(async (tx) => {
        let ticketCode = generateComplaintTicketCode();
        for (let attempt = 0; attempt < 5; attempt++) {
          const check = await tx.query<{ id: string }>(
            'SELECT id FROM complaints WHERE ticket_code = $1',
            [ticketCode]
          );
          if (check.rows.length === 0) break;
          ticketCode = generateComplaintTicketCode();
        }

        const accessSecret = generateAccessCode();
        const accessSecretHash = hashToken(accessSecret);
        const complaintId = crypto.randomUUID();

        await tx.query(
          `INSERT INTO complaints (
             id, ticket_code, access_secret_hash, category_id, subject, description,
             reporter_name, reporter_contact, status
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'SUBMITTED')`,
          [
            complaintId,
            ticketCode,
            accessSecretHash,
            d.categoryId,
            d.subject,
            d.description,
            d.reporterName,
            d.reporterContact,
          ]
        );

        await tx.query(
          `INSERT INTO complaint_status_logs (id, complaint_id, from_status, to_status, note)
           VALUES ($1, $2, NULL, 'SUBMITTED', $3)`,
          [crypto.randomUUID(), complaintId, 'Laporan privat berhasil diterima oleh sistem sekolah.']
        );

        await writeAuditLog(tx, {
          action: 'complaint.submitted',
          entityType: 'complaint',
          entityId: complaintId,
          status: 'SUCCESS',
          ...extractRequestMeta(req),
          metadata: { ticketCode, categoryId: d.categoryId, anonymous: !d.reporterName },
        });

        const out: ComplaintReceipt = {
          complaintId,
          ticketCode,
          accessSecret,
          status: 'SUBMITTED',
          createdAt: new Date().toISOString(),
        };
        return out;
      });

      res.status(201).json(receipt);
    } catch (error) {
      console.error('[ZENPRO COMPLAINTS] Public submit failed:', error);
      res.status(500).json({ error: { code: 'COMPLAINT_SUBMIT_ERROR', message: 'Gagal mengirim pengaduan.' } });
    }
  });

  // Upload private evidence attachment (PDF/JPG/PNG/WEBP, strictly PRIVATE visibility)
  router.post('/attachments', submitLimiter, upload.single('file'), async (req: Request, res: Response) => {
    try {
      const ticketCode = String(req.body?.ticketCode || '').trim().toUpperCase();
      const accessSecret = String(req.body?.accessSecret || '').trim().toUpperCase();

      if (!ticketCode || !accessSecret) {
        res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Kode tiket dan kode rahasia wajib diisi.' } });
        return;
      }
      if (!req.file) {
        res.status(400).json({ error: { code: 'FILE_REQUIRED', message: 'Pilih berkas bukti terlebih dahulu.' } });
        return;
      }

      const compRes = await db.query<{ id: string; access_secret_hash: string }>(
        'SELECT id, access_secret_hash FROM complaints WHERE ticket_code = $1 LIMIT 1',
        [ticketCode]
      );
      if (
        compRes.rows.length === 0 ||
        !timingSafeStringEqual(hashToken(accessSecret), compRes.rows[0].access_secret_hash)
      ) {
        res.status(403).json({ error: { code: 'INVALID_CREDENTIALS', message: 'Kode tiket atau kode rahasia tidak cocok.' } });
        return;
      }

      const validated = validateUploadedFile(req.file.buffer, req.file.originalname, req.file.mimetype);
      if (!validated.valid) {
        res.status(400).json({ error: { code: 'INVALID_FILE', message: validated.reason } });
        return;
      }
      if (!ALLOWED_ATTACHMENT_MIMES.has(validated.detectedMime)) {
        res.status(400).json({
          error: { code: 'UNSUPPORTED_FILE', message: 'Lampiran pengaduan hanya mendukung PDF, JPG, PNG, atau WEBP.' },
        });
        return;
      }

      const complaintId = compRes.rows[0].id;
      const mediaId = crypto.randomUUID();
      const attachmentId = crypto.randomUUID();
      const storageKey = buildStorageKey('PRIVATE', mediaId, validated.extension);
      await storage.save(storageKey, req.file.buffer);

      try {
        await db.transaction(async (tx) => {
          await tx.query(
            `INSERT INTO media_assets (
               id, visibility, original_filename, storage_key, mime_type, size_bytes, checksum_sha256
             ) VALUES ($1, 'PRIVATE', $2, $3, $4, $5, $6)`,
            [
              mediaId,
              validated.safeOriginalFilename,
              storageKey,
              validated.detectedMime,
              req.file!.buffer.length,
              validated.checksumSha256,
            ]
          );
          await tx.query(
            'INSERT INTO complaint_attachments (id, complaint_id, media_asset_id) VALUES ($1, $2, $3)',
            [attachmentId, complaintId, mediaId]
          );
          await writeAuditLog(tx, {
            action: 'complaint.attachment.uploaded',
            entityType: 'complaint_attachment',
            entityId: attachmentId,
            status: 'SUCCESS',
            ...extractRequestMeta(req),
            metadata: { ticketCode, mimeType: validated.detectedMime },
          });
        });
      } catch (dbErr) {
        await storage.remove(storageKey).catch(() => {});
        throw dbErr;
      }

      res.status(201).json({
        id: attachmentId,
        mediaAssetId: mediaId,
        originalFilename: validated.safeOriginalFilename,
      });
    } catch (error) {
      console.error('[ZENPRO COMPLAINTS] Attachment upload failed:', error);
      res.status(500).json({ error: { code: 'ATTACHMENT_ERROR', message: 'Gagal mengunggah lampiran privat.' } });
    }
  });

  // Track Private Ticket Status & Thread
  router.post('/track', trackLimiter, async (req: Request, res: Response) => {
    const parsed = trackComplaintSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Kode tiket dan kode rahasia wajib diisi.' } });
      return;
    }
    const ticketCode = parsed.data.ticketCode.toUpperCase();
    const accessSecret = parsed.data.accessSecret.toUpperCase();

    try {
      const compRes = await db.query<{
        id: string;
        ticket_code: string;
        access_secret_hash: string;
        cat_name_id: string;
        subject: string;
        description: string;
        status: string;
        created_at: Date | string;
        updated_at: Date | string;
      }>(
        `SELECT c.id, c.ticket_code, c.access_secret_hash, cat.name_id AS cat_name_id,
                c.subject, c.description, c.status, c.created_at, c.updated_at
         FROM complaints c
         JOIN complaint_categories cat ON cat.id = c.category_id
         WHERE c.ticket_code = $1
         LIMIT 1`,
        [ticketCode]
      );

      if (
        compRes.rows.length === 0 ||
        !timingSafeStringEqual(hashToken(accessSecret), compRes.rows[0].access_secret_hash)
      ) {
        res.status(404).json({ error: { code: 'TICKET_NOT_FOUND', message: 'Kode tiket atau kode rahasia tidak cocok.' } });
        return;
      }

      const c = compRes.rows[0];
      const [attRes, msgRes, logRes] = await Promise.all([
        db.query<{
          id: string;
          original_filename: string;
          mime_type: string;
          size_bytes: number | string;
          created_at: Date | string;
        }>(
          `SELECT a.id, m.original_filename, m.mime_type, m.size_bytes, a.created_at
           FROM complaint_attachments a
           JOIN media_assets m ON m.id = a.media_asset_id
           WHERE a.complaint_id = $1
           ORDER BY a.created_at ASC`,
          [c.id]
        ),
        db.query<{
          id: string;
          sender_type: string;
          message: string;
          created_at: Date | string;
        }>(
          `SELECT id, sender_type, message, created_at
           FROM complaint_messages
           WHERE complaint_id = $1
           ORDER BY created_at ASC`,
          [c.id]
        ),
        db.query<{
          id: string;
          from_status: string | null;
          to_status: string;
          note: string | null;
          created_at: Date | string;
        }>(
          `SELECT id, from_status, to_status, note, created_at
           FROM complaint_status_logs
           WHERE complaint_id = $1
           ORDER BY created_at DESC`,
          [c.id]
        ),
      ]);

      const payload: PublicComplaintTrackResult = {
        ticketCode: c.ticket_code,
        categoryName: c.cat_name_id,
        subject: c.subject,
        description: c.description,
        status: c.status as ComplaintStatus,
        createdAt: new Date(c.created_at).toISOString(),
        updatedAt: new Date(c.updated_at).toISOString(),
        attachments: attRes.rows.map((a) => ({
          id: a.id,
          originalFilename: a.original_filename,
          mimeType: a.mime_type,
          sizeBytes: Number(a.size_bytes),
          createdAt: new Date(a.created_at).toISOString(),
        })),
        messages: msgRes.rows.map((m) => ({
          id: m.id,
          senderType: m.sender_type === 'STAFF' ? 'STAFF' : 'REPORTER',
          message: m.message,
          createdAt: new Date(m.created_at).toISOString(),
        })),
        statusHistory: logRes.rows.map((l) => ({
          id: l.id,
          fromStatus: l.from_status,
          toStatus: l.to_status,
          note: l.note,
          createdAt: new Date(l.created_at).toISOString(),
        })),
      };

      res.json(payload);
    } catch (error) {
      console.error('[ZENPRO COMPLAINTS] Track failed:', error);
      res.status(500).json({ error: { code: 'COMPLAINT_TRACK_ERROR', message: 'Gagal memuat status tiket.' } });
    }
  });

  router.post('/reply', trackLimiter, async (req: Request, res: Response) => {
    const parsed = reporterReplySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Pesan tidak valid.' } });
      return;
    }

    const ticketCode = parsed.data.ticketCode.toUpperCase();
    const accessSecret = parsed.data.accessSecret.toUpperCase();

    const compRes = await db.query<{ id: string; access_secret_hash: string; status: string }>(
      'SELECT id, access_secret_hash, status FROM complaints WHERE ticket_code = $1 LIMIT 1',
      [ticketCode]
    );
    if (
      compRes.rows.length === 0 ||
      !timingSafeStringEqual(hashToken(accessSecret), compRes.rows[0].access_secret_hash)
    ) {
      res.status(403).json({ error: { code: 'INVALID_CREDENTIALS', message: 'Kode tiket atau kode rahasia tidak cocok.' } });
      return;
    }
    if (compRes.rows[0].status === 'CLOSED') {
      res.status(400).json({ error: { code: 'TICKET_CLOSED', message: 'Tiket pengaduan sudah ditutup.' } });
      return;
    }

    const msgId = crypto.randomUUID();
    await db.query(
      `INSERT INTO complaint_messages (id, complaint_id, sender_type, message)
       VALUES ($1, $2, 'REPORTER', $3)`,
      [msgId, compRes.rows[0].id, parsed.data.message]
    );
    await db.query('UPDATE complaints SET updated_at = NOW() WHERE id = $1', [compRes.rows[0].id]);
    res.status(201).json({ id: msgId });
  });

  return router;
}

export function createAdminComplaintsRouter(db: DbClient, config: AppConfig): Router {
  const router = Router();
  const storage = new LocalStorageDriver(config.storageLocalRoot);

  router.use(requireAuth(db));
  router.use(requireCsrf(db));

  const checkAccess = (req: AuthenticatedRequest): { manageAll: boolean; readAssigned: boolean; canRespond: boolean } => {
    const perms = req.auth!.user.permissions;
    return {
      manageAll: hasPermission(perms, 'complaints.manage_all'),
      readAssigned: hasPermission(perms, 'complaints.read_assigned'),
      canRespond: hasPermission(perms, 'complaints.respond') || hasPermission(perms, 'complaints.manage_all'),
    };
  };

  router.get('/', async (req: AuthenticatedRequest, res) => {
    const access = checkAccess(req);
    if (!access.manageAll && !access.readAssigned) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Anda tidak memiliki izin mengakses modul pengaduan.' } });
      return;
    }

    try {
      const statusFilter = typeof req.query.status === 'string' && req.query.status ? req.query.status : null;
      const params: unknown[] = [];
      const where: string[] = ['1=1'];

      // STRICT RBAC SCOPING: COMPLAINT_HANDLER sees ONLY assigned tickets
      if (!access.manageAll) {
        params.push(req.auth!.user.id);
        where.push(`c.assigned_to_id = $${params.length}`);
      }
      if (statusFilter) {
        params.push(statusFilter);
        where.push(`c.status = $${params.length}`);
      }

      const [rowsRes, handlersRes] = await Promise.all([
        db.query<{
          id: string;
          ticket_code: string;
          category_id: string;
          cat_name: string;
          subject: string;
          reporter_name: string | null;
          status: string;
          assigned_to_id: string | null;
          assigned_name: string | null;
          msg_count: string;
          att_count: string;
          created_at: Date | string;
          updated_at: Date | string;
        }>(
          `SELECT c.id, c.ticket_code, c.category_id, cat.name_id AS cat_name,
                  c.subject, c.reporter_name, c.status, c.assigned_to_id, u.full_name AS assigned_name,
                  (SELECT COUNT(*)::text FROM complaint_messages m WHERE m.complaint_id = c.id) AS msg_count,
                  (SELECT COUNT(*)::text FROM complaint_attachments a WHERE a.complaint_id = c.id) AS att_count,
                  c.created_at, c.updated_at
           FROM complaints c
           JOIN complaint_categories cat ON cat.id = c.category_id
           LEFT JOIN users u ON u.id = c.assigned_to_id
           WHERE ${where.join(' AND ')}
           ORDER BY c.updated_at DESC
           LIMIT 200`,
          params
        ),
        access.manageAll
          ? db.query<{ id: string; full_name: string; email: string }>(
              `SELECT DISTINCT u.id, u.full_name, u.email
               FROM users u
               JOIN user_roles ur ON ur.user_id = u.id
               JOIN roles r ON r.id = ur.role_id
               WHERE u.is_active = TRUE AND u.deleted_at IS NULL
                 AND r.code IN ('SUPER_ADMIN', 'ADMIN', 'COMPLAINT_HANDLER')
               ORDER BY u.full_name ASC`
            )
          : Promise.resolve({ rows: [] as Array<{ id: string; full_name: string; email: string }> }),
      ]);

      const items: AdminComplaintListItem[] = rowsRes.rows.map((r) => ({
        id: r.id,
        ticketCode: r.ticket_code,
        categoryId: r.category_id,
        categoryName: r.cat_name,
        subject: r.subject,
        reporterName: r.reporter_name,
        status: r.status as ComplaintStatus,
        assignedToId: r.assigned_to_id,
        assignedToName: r.assigned_name,
        messageCount: Number.parseInt(r.msg_count || '0', 10),
        attachmentCount: Number.parseInt(r.att_count || '0', 10),
        createdAt: new Date(r.created_at).toISOString(),
        updatedAt: new Date(r.updated_at).toISOString(),
      }));

      res.json({
        items,
        handlers: handlersRes.rows.map((h) => ({ id: h.id, fullName: h.full_name, email: h.email })),
        canManageAll: access.manageAll,
      });
    } catch (error) {
      console.error('[ZENPRO COMPLAINTS ADMIN] List failed:', error);
      res.status(500).json({ error: { code: 'COMPLAINTS_LIST_ERROR', message: 'Gagal memuat daftar pengaduan.' } });
    }
  });

  router.get('/:id', async (req: AuthenticatedRequest, res) => {
    const access = checkAccess(req);
    if (!access.manageAll && !access.readAssigned) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Akses ditolak.' } });
      return;
    }
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: { code: 'INVALID_ID', message: 'ID pengaduan tidak valid.' } });
      return;
    }

    try {
      const compRes = await db.query<{
        id: string;
        ticket_code: string;
        category_id: string;
        cat_slug: string;
        cat_name: string;
        subject: string;
        description: string;
        reporter_name: string | null;
        reporter_contact: string | null;
        status: string;
        assigned_to_id: string | null;
        assigned_name: string | null;
        assigned_email: string | null;
        created_at: Date | string;
        updated_at: Date | string;
      }>(
        `SELECT c.id, c.ticket_code, c.category_id, cat.slug AS cat_slug, cat.name_id AS cat_name,
                c.subject, c.description, c.reporter_name, c.reporter_contact, c.status,
                c.assigned_to_id, u.full_name AS assigned_name, u.email AS assigned_email,
                c.created_at, c.updated_at
         FROM complaints c
         JOIN complaint_categories cat ON cat.id = c.category_id
         LEFT JOIN users u ON u.id = c.assigned_to_id
         WHERE c.id = $1
         LIMIT 1`,
        [idCheck.data]
      );
      if (compRes.rows.length === 0) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Pengaduan tidak ditemukan.' } });
        return;
      }

      const c = compRes.rows[0];
      if (!access.manageAll && c.assigned_to_id !== req.auth!.user.id) {
        res.status(403).json({
          error: { code: 'FORBIDDEN_ASSIGNMENT', message: 'Anda hanya dapat mengakses pengaduan yang ditugaskan kepada Anda.' },
        });
        return;
      }

      const [attRes, msgRes, logRes] = await Promise.all([
        db.query<{
          id: string;
          media_asset_id: string;
          original_filename: string;
          mime_type: string;
          size_bytes: number | string;
          created_at: Date | string;
        }>(
          `SELECT a.id, a.media_asset_id, m.original_filename, m.mime_type, m.size_bytes, a.created_at
           FROM complaint_attachments a
           JOIN media_assets m ON m.id = a.media_asset_id
           WHERE a.complaint_id = $1
           ORDER BY a.created_at ASC`,
          [c.id]
        ),
        db.query<{
          id: string;
          sender_type: string;
          sender_name: string | null;
          message: string;
          created_at: Date | string;
        }>(
          `SELECT m.id, m.sender_type, u.full_name AS sender_name, m.message, m.created_at
           FROM complaint_messages m
           LEFT JOIN users u ON u.id = m.sender_user_id
           WHERE m.complaint_id = $1
           ORDER BY m.created_at ASC`,
          [c.id]
        ),
        db.query<{
          id: string;
          from_status: string | null;
          to_status: string;
          actor_name: string | null;
          note: string | null;
          created_at: Date | string;
        }>(
          `SELECT l.id, l.from_status, l.to_status, u.full_name AS actor_name, l.note, l.created_at
           FROM complaint_status_logs l
           LEFT JOIN users u ON u.id = l.actor_user_id
           WHERE l.complaint_id = $1
           ORDER BY l.created_at DESC`,
          [c.id]
        ),
      ]);

      const actor = req.auth!.user;
      await writeAuditLog(db, {
        actorUserId: actor.id,
        actorEmail: actor.email,
        action: 'complaint.viewed',
        entityType: 'complaint',
        entityId: c.id,
        status: 'SUCCESS',
        ...extractRequestMeta(req),
        metadata: { ticketCode: c.ticket_code },
      });

      const detail: AdminComplaintDetail = {
        id: c.id,
        ticketCode: c.ticket_code,
        category: { id: c.category_id, slug: c.cat_slug, nameId: c.cat_name },
        subject: c.subject,
        description: c.description,
        reporterName: c.reporter_name,
        reporterContact: c.reporter_contact,
        status: c.status as ComplaintStatus,
        assignedTo: c.assigned_to_id
          ? { id: c.assigned_to_id, fullName: c.assigned_name || '', email: c.assigned_email || '' }
          : null,
        createdAt: new Date(c.created_at).toISOString(),
        updatedAt: new Date(c.updated_at).toISOString(),
        attachments: attRes.rows.map((a) => ({
          id: a.id,
          mediaAssetId: a.media_asset_id,
          originalFilename: a.original_filename,
          mimeType: a.mime_type,
          sizeBytes: Number(a.size_bytes),
          createdAt: new Date(a.created_at).toISOString(),
        })),
        messages: msgRes.rows.map((m) => ({
          id: m.id,
          senderType: m.sender_type === 'STAFF' ? 'STAFF' : 'REPORTER',
          senderName: m.sender_name,
          message: m.message,
          createdAt: new Date(m.created_at).toISOString(),
        })),
        statusHistory: logRes.rows.map((l) => ({
          id: l.id,
          fromStatus: l.from_status,
          toStatus: l.to_status,
          actorName: l.actor_name,
          note: l.note,
          createdAt: new Date(l.created_at).toISOString(),
        })),
      };

      res.json(detail);
    } catch (error) {
      console.error('[ZENPRO COMPLAINTS ADMIN] Detail failed:', error);
      res.status(500).json({ error: { code: 'COMPLAINT_DETAIL_ERROR', message: 'Gagal memuat detail pengaduan.' } });
    }
  });

  router.get('/:id/attachments/:attId/download', async (req: AuthenticatedRequest, res) => {
    const access = checkAccess(req);
    if (!access.manageAll && !access.readAssigned) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Akses ditolak.' } });
      return;
    }
    const compIdCheck = uuidSchema.safeParse(req.params.id);
    const attIdCheck = uuidSchema.safeParse(req.params.attId);
    if (!compIdCheck.success || !attIdCheck.success) {
      res.status(400).json({ error: { code: 'INVALID_ID', message: 'ID lampiran tidak valid.' } });
      return;
    }

    const rowRes = await db.query<{
      assigned_to_id: string | null;
      storage_key: string;
      original_filename: string;
      mime_type: string;
    }>(
      `SELECT c.assigned_to_id, m.storage_key, m.original_filename, m.mime_type
       FROM complaint_attachments a
       JOIN complaints c ON c.id = a.complaint_id
       JOIN media_assets m ON m.id = a.media_asset_id
       WHERE a.id = $1 AND a.complaint_id = $2
       LIMIT 1`,
      [attIdCheck.data, compIdCheck.data]
    );
    if (rowRes.rows.length === 0) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Lampiran tidak ditemukan.' } });
      return;
    }
    if (!access.manageAll && rowRes.rows[0].assigned_to_id !== req.auth!.user.id) {
      res.status(403).json({ error: { code: 'FORBIDDEN_ASSIGNMENT', message: 'Akses lampiran dibatasi untuk petugas tertunjuk.' } });
      return;
    }

    const file = rowRes.rows[0];
    const data = await storage.read(file.storage_key);
    const actor = req.auth!.user;
    await writeAuditLog(db, {
      actorUserId: actor.id,
      actorEmail: actor.email,
      action: 'complaint.attachment.downloaded',
      entityType: 'complaint_attachment',
      entityId: attIdCheck.data,
      status: 'SUCCESS',
      ...extractRequestMeta(req),
      metadata: { complaintId: compIdCheck.data },
    });

    res.setHeader('Content-Type', file.mime_type);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Disposition', `attachment; filename="${file.original_filename.replace(/"/g, '')}"`);
    res.send(data);
  });

  router.patch('/:id/assign', requirePermission(db, 'complaints.manage_all'), async (req: AuthenticatedRequest, res) => {
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: { code: 'INVALID_ID', message: 'ID pengaduan tidak valid.' } });
      return;
    }
    const parsed = assignComplaintSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Data penugasan tidak valid.' } });
      return;
    }

    const actor = req.auth!.user;
    await db.query(
      'UPDATE complaints SET assigned_to_id = $1, updated_at = NOW() WHERE id = $2',
      [parsed.data.assignedToId, idCheck.data]
    );
    await writeAuditLog(db, {
      actorUserId: actor.id,
      actorEmail: actor.email,
      action: 'complaint.assigned',
      entityType: 'complaint',
      entityId: idCheck.data,
      status: 'SUCCESS',
      ...extractRequestMeta(req),
      metadata: { assignedToId: parsed.data.assignedToId },
    });
    res.json({ ok: true, id: idCheck.data, assignedToId: parsed.data.assignedToId });
  });

  router.patch('/:id/status', async (req: AuthenticatedRequest, res) => {
    const access = checkAccess(req);
    if (!access.canRespond) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Anda tidak memiliki izin mengubah status pengaduan.' } });
      return;
    }
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: { code: 'INVALID_ID', message: 'ID pengaduan tidak valid.' } });
      return;
    }
    const parsed = updateComplaintStatusSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Status pengaduan tidak valid.' } });
      return;
    }

    const comp = await db.query<{ id: string; status: string; assigned_to_id: string | null; ticket_code: string }>(
      'SELECT id, status, assigned_to_id, ticket_code FROM complaints WHERE id = $1',
      [idCheck.data]
    );
    if (comp.rows.length === 0) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Pengaduan tidak ditemukan.' } });
      return;
    }
    if (!access.manageAll && comp.rows[0].assigned_to_id !== req.auth!.user.id) {
      res.status(403).json({ error: { code: 'FORBIDDEN_ASSIGNMENT', message: 'Hanya petugas tertunjuk yang dapat memperbarui tiket ini.' } });
      return;
    }

    const actor = req.auth!.user;
    await db.transaction(async (tx) => {
      await tx.query('UPDATE complaints SET status = $1, updated_at = NOW() WHERE id = $2', [
        parsed.data.status,
        idCheck.data,
      ]);
      await tx.query(
        `INSERT INTO complaint_status_logs (id, complaint_id, from_status, to_status, actor_user_id, note)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [crypto.randomUUID(), idCheck.data, comp.rows[0].status, parsed.data.status, actor.id, parsed.data.note || null]
      );
      await writeAuditLog(tx, {
        actorUserId: actor.id,
        actorEmail: actor.email,
        action: 'complaint.status_update',
        entityType: 'complaint',
        entityId: idCheck.data,
        status: 'SUCCESS',
        ...extractRequestMeta(req),
        metadata: {
          ticketCode: comp.rows[0].ticket_code,
          fromStatus: comp.rows[0].status,
          toStatus: parsed.data.status,
        },
      });
    });

    res.json({ ok: true, id: idCheck.data, status: parsed.data.status });
  });

  router.post('/:id/reply', async (req: AuthenticatedRequest, res) => {
    const access = checkAccess(req);
    if (!access.canRespond) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Anda tidak memiliki izin membalas pengaduan.' } });
      return;
    }
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: { code: 'INVALID_ID', message: 'ID pengaduan tidak valid.' } });
      return;
    }
    const parsed = staffReplySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Tanggapan tidak valid.' } });
      return;
    }

    const comp = await db.query<{ id: string; assigned_to_id: string | null; ticket_code: string }>(
      'SELECT id, assigned_to_id, ticket_code FROM complaints WHERE id = $1',
      [idCheck.data]
    );
    if (comp.rows.length === 0) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Pengaduan tidak ditemukan.' } });
      return;
    }
    if (!access.manageAll && comp.rows[0].assigned_to_id !== req.auth!.user.id) {
      res.status(403).json({ error: { code: 'FORBIDDEN_ASSIGNMENT', message: 'Hanya petugas tertunjuk yang dapat membalas tiket ini.' } });
      return;
    }

    const actor = req.auth!.user;
    const msgId = crypto.randomUUID();
    await db.transaction(async (tx) => {
      await tx.query(
        `INSERT INTO complaint_messages (id, complaint_id, sender_type, sender_user_id, message)
         VALUES ($1, $2, 'STAFF', $3, $4)`,
        [msgId, idCheck.data, actor.id, parsed.data.message]
      );
      await tx.query('UPDATE complaints SET updated_at = NOW() WHERE id = $1', [idCheck.data]);
      await writeAuditLog(tx, {
        actorUserId: actor.id,
        actorEmail: actor.email,
        action: 'complaint.replied',
        entityType: 'complaint',
        entityId: idCheck.data,
        status: 'SUCCESS',
        ...extractRequestMeta(req),
        metadata: { ticketCode: comp.rows[0].ticket_code },
      });
    });

    res.status(201).json({ id: msgId });
  });

  return router;
}
