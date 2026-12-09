import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import multer from 'multer';
import { z } from 'zod';
import type {
  AdminPpdbApplicationDetail,
  AdminPpdbApplicationListItem,
  AdmissionPeriodItem,
  DocumentVerificationStatus,
  PpdbApplicationStatus,
  PpdbSubmissionReceipt,
  PublicPpdbOverview,
  PublicPpdbStatusResult,
} from '../../shared/ppdbTypes';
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
import {
  decryptSensitiveField,
  encryptSensitiveField,
  escapeCsvCell,
  generateAccessCode,
  generateRegistrationNumber,
  hmacLookupHash,
  maskFullName,
  maskNik,
} from '../security/crypto';
import { hashToken, timingSafeStringEqual } from '../security/token';
import { writeAuditLog } from '../services/auditService';
import {
  buildStorageKey,
  LocalStorageDriver,
  validateUploadedFile,
} from '../storage/storageDriver';

const ALLOWED_PPDB_STATUSES = [
  'DRAFT',
  'SUBMITTED',
  'UNDER_REVIEW',
  'DOCUMENTS_INCOMPLETE',
  'VERIFIED',
  'ACCEPTED',
  'REJECTED',
  'WAITLISTED',
] as const;

const ALLOWED_DOC_STATUSES = ['PENDING', 'APPROVED', 'REJECTED'] as const;

const ALLOWED_APPLICANT_UPLOAD_MIMES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
]);

const uuidSchema = z.string().uuid('Format ID tidak valid.');

const publicRegisterSchema = z.object({
  periodId: z.string().uuid('Periode PPDB tidak valid.'),
  trackId: z.string().uuid('Jalur pendaftaran tidak valid.'),
  studyProgramId: z.string().uuid('Program keahlian pilihan tidak valid.'),
  fullName: z.string().trim().min(3, 'Nama lengkap minimal 3 karakter.').max(180),
  nik: z.string().trim().regex(/^\d{16}$/, 'NIK harus terdiri dari tepat 16 digit angka.'),
  nisn: z
    .string()
    .trim()
    .regex(/^\d{10}$/, 'NISN harus terdiri dari tepat 10 digit angka.')
    .optional()
    .or(z.literal(''))
    .transform((v) => (v ? v : null)),
  birthPlace: z.string().trim().min(2, 'Tempat lahir wajib diisi.').max(120),
  birthDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal lahir harus YYYY-MM-DD.'),
  gender: z.enum(['L', 'P']),
  originSchool: z.string().trim().min(3, 'Asal sekolah wajib diisi.').max(180),
  phone: z
    .string()
    .trim()
    .regex(/^[+0-9\s-]{8,20}$/, 'Nomor telepon tidak valid.'),
  email: z
    .union([z.string().trim().email('Format email tidak valid.').max(255), z.literal(''), z.null()])
    .optional()
    .transform((v) => (v ? v : null)),
  address: z.object({
    street: z.string().trim().min(4, 'Alamat jalan wajib diisi.').max(300),
    village: z.string().trim().max(120).optional().default(''),
    district: z.string().trim().max(120).optional().default(''),
    city: z.string().trim().min(2, 'Kota/Kabupaten wajib diisi.').max(120),
    province: z.string().trim().min(2, 'Provinsi wajib diisi.').max(120),
    postalCode: z.string().trim().max(20).optional().default(''),
  }),
  guardian: z.object({
    relationType: z.enum(['AYAH', 'IBU', 'WALI']),
    fullName: z.string().trim().min(3, 'Nama orang tua/wali minimal 3 karakter.').max(180),
    phone: z
      .string()
      .trim()
      .regex(/^[+0-9\s-]{8,20}$/, 'Nomor telepon orang tua/wali tidak valid.'),
    occupation: z.string().trim().max(120).optional().default(''),
  }),
});

const publicStatusSchema = z.object({
  registrationNumber: z.string().trim().min(6).max(64),
  accessCode: z.string().trim().min(6).max(32),
});

const createPeriodSchema = z.object({
  academicYear: z.string().trim().min(4).max(20),
  name: z.string().trim().min(3).max(160),
  startDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/),
  isActive: z.boolean().optional().default(false),
});

const updatePeriodSchema = z.object({
  academicYear: z.string().trim().min(4).max(20).optional(),
  name: z.string().trim().min(3).max(160).optional(),
  startDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  endDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  isActive: z.boolean().optional(),
});

const createTrackSchema = z.object({
  code: z.string().trim().regex(/^[A-Z0-9_-]{2,32}$/, 'Kode jalur gunakan huruf besar/angka (mis. REGULER).'),
  nameId: z.string().trim().min(2).max(120),
  nameEn: z.string().trim().min(2).max(120),
  description: z.string().trim().max(400).optional().nullable(),
  quota: z.number().int().min(1).max(10000).optional().nullable(),
});

const createRequirementSchema = z.object({
  code: z.string().trim().regex(/^[A-Z0-9_-]{2,32}$/, 'Kode berkas gunakan huruf besar/angka (mis. KK).'),
  labelId: z.string().trim().min(2).max(160),
  labelEn: z.string().trim().min(2).max(160),
  isRequired: z.boolean().default(true),
  allowedMime: z.string().trim().max(120).optional().default('PDF, JPG, PNG, WEBP'),
  maxSizeKb: z.number().int().min(100).max(5120).optional().default(5120),
});

const createAnnouncementSchema = z.object({
  titleId: z.string().trim().min(3).max(200),
  titleEn: z.string().trim().max(200).optional().default(''),
  bodyId: z.string().trim().min(5).max(4000),
  bodyEn: z.string().trim().max(4000).optional().default(''),
  isPublished: z.boolean().optional().default(true),
});

const updateAnnouncementSchema = z.object({
  titleId: z.string().trim().min(3).max(200).optional(),
  titleEn: z.string().trim().max(200).optional(),
  bodyId: z.string().trim().min(5).max(4000).optional(),
  bodyEn: z.string().trim().max(4000).optional(),
  isPublished: z.boolean().optional(),
});

const updateApplicationStatusSchema = z.object({
  status: z.enum(ALLOWED_PPDB_STATUSES),
  note: z.string().trim().max(500).optional().default(''),
});

const verifyDocumentSchema = z.object({
  verificationStatus: z.enum(ALLOWED_DOC_STATUSES),
  reviewerNote: z.string().trim().max(400).optional().default(''),
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
});

function parseLocale(raw: unknown): 'id' | 'en' {
  return String(raw || '').toLowerCase() === 'en' ? 'en' : 'id';
}

function toIsoDate(val: Date | string | null): string {
  if (!val) return '';
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  return String(val).slice(0, 10);
}

export function createPublicPpdbRouter(db: DbClient, config: AppConfig): Router {
  const router = Router();
  const storage = new LocalStorageDriver(config.storageLocalRoot);

  const registerLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: config.nodeEnv === 'test' ? 100 : 20,
    keyPrefix: 'ppdb-register',
  });
  const statusLimiter = createRateLimiter({
    windowMs: 10 * 60 * 1000,
    maxRequests: config.nodeEnv === 'test' ? 100 : 30,
    keyPrefix: 'ppdb-status',
  });
  const docUploadLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: config.nodeEnv === 'test' ? 100 : 30,
    keyPrefix: 'ppdb-upload',
  });

  router.get('/overview', async (req: Request, res: Response) => {
    try {
      const locale = parseLocale(req.query.locale);
      const periodRes = await db.query<{
        id: string;
        academic_year: string;
        name: string;
        start_date: Date | string;
        end_date: Date | string;
      }>(
        `SELECT id, academic_year, name, start_date, end_date
         FROM admission_periods
         WHERE is_active = TRUE
         ORDER BY created_at DESC
         LIMIT 1`
      );

      const programsRes = await db.query<{
        id: string;
        code: string;
        name_id: string | null;
        summary_id: string | null;
        name_en: string | null;
        summary_en: string | null;
      }>(
        `SELECT sp.id, sp.code, ti.name AS name_id, ti.summary AS summary_id,
                te.name AS name_en, te.summary AS summary_en
         FROM study_programs sp
         LEFT JOIN study_program_translations ti ON ti.study_program_id = sp.id AND ti.locale = 'id'
         LEFT JOIN study_program_translations te ON te.study_program_id = sp.id AND te.locale = 'en'
         WHERE sp.is_active = TRUE AND sp.deleted_at IS NULL
         ORDER BY sp.sort_order ASC, sp.code ASC`
      );

      const studyPrograms = programsRes.rows.map((r) => ({
        id: r.id,
        code: r.code,
        name: locale === 'en' && r.name_en?.trim() ? r.name_en : r.name_id || r.code,
        summary: locale === 'en' && r.summary_en?.trim() ? r.summary_en : r.summary_id || '',
      }));

      if (periodRes.rows.length === 0) {
        const closed: PublicPpdbOverview = {
          isOpen: false,
          activePeriod: null,
          tracks: [],
          requirements: [],
          studyPrograms,
          announcements: [],
        };
        res.json(closed);
        return;
      }

      const p = periodRes.rows[0];
      const [tracksRes, reqsRes, annRes] = await Promise.all([
        db.query<{
          id: string;
          code: string;
          name_id: string;
          name_en: string;
          description: string | null;
          quota: number | null;
        }>(
          'SELECT id, code, name_id, name_en, description, quota FROM admission_tracks WHERE period_id = $1 ORDER BY code ASC',
          [p.id]
        ),
        db.query<{
          id: string;
          code: string;
          label_id: string;
          label_en: string;
          is_required: boolean;
          allowed_mime: string | null;
          max_size_kb: number | null;
        }>(
          'SELECT id, code, label_id, label_en, is_required, allowed_mime, max_size_kb FROM admission_requirements WHERE period_id = $1 ORDER BY is_required DESC, code ASC',
          [p.id]
        ),
        db.query<{
          id: string;
          title_id: string;
          title_en: string;
          body_id: string;
          body_en: string;
          published_at: Date | string | null;
        }>(
          `SELECT id, title_id, title_en, body_id, body_en, published_at
           FROM admission_announcements
           WHERE period_id = $1 AND is_published = TRUE
           ORDER BY published_at DESC NULLS LAST, created_at DESC`,
          [p.id]
        ),
      ]);

      const tracks = tracksRes.rows.map((t) => ({
        id: t.id,
        code: t.code,
        name: locale === 'en' && t.name_en?.trim() ? t.name_en : t.name_id,
        description: t.description,
        quota: t.quota,
      }));

      const payload: PublicPpdbOverview = {
        isOpen: tracks.length > 0 && studyPrograms.length > 0,
        activePeriod: {
          id: p.id,
          academicYear: p.academic_year,
          name: p.name,
          startDate: toIsoDate(p.start_date),
          endDate: toIsoDate(p.end_date),
        },
        tracks,
        requirements: reqsRes.rows.map((r) => ({
          id: r.id,
          code: r.code,
          label: locale === 'en' && r.label_en?.trim() ? r.label_en : r.label_id,
          isRequired: r.is_required,
          allowedMime: r.allowed_mime,
          maxSizeKb: r.max_size_kb,
        })),
        studyPrograms,
        announcements: annRes.rows.map((a) => ({
          id: a.id,
          title: locale === 'en' && a.title_en?.trim() ? a.title_en : a.title_id,
          body: locale === 'en' && a.body_en?.trim() ? a.body_en : a.body_id,
          publishedAt: a.published_at ? new Date(a.published_at).toISOString() : null,
        })),
      };

      res.json(payload);
    } catch (error) {
      console.error('[ZENPRO PPDB] Public overview failed:', error);
      res.status(500).json({ error: { code: 'PPDB_OVERVIEW_ERROR', message: 'Gagal memuat informasi PPDB/SPMB.' } });
    }
  });

  router.post('/register', registerLimiter, async (req: Request, res: Response) => {
    const parsed = publicRegisterSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: parsed.error.issues[0]?.message || 'Formulir pendaftaran belum lengkap.',
          issues: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
        },
      });
      return;
    }

    const d = parsed.data;
    const nikHash = hmacLookupHash(d.nik, config.sessionSecret);
    const nikEncrypted = encryptSensitiveField(d.nik, config.sessionSecret);

    try {
      const outcome = await db.transaction(async (tx) => {
        const periodRes = await tx.query<{ id: string; academic_year: string; name: string }>(
          'SELECT id, academic_year, name FROM admission_periods WHERE id = $1 AND is_active = TRUE',
          [d.periodId]
        );
        if (periodRes.rows.length === 0) return { kind: 'PERIOD_CLOSED' as const };

        const trackRes = await tx.query<{ id: string; name_id: string }>(
          'SELECT id, name_id FROM admission_tracks WHERE id = $1 AND period_id = $2',
          [d.trackId, d.periodId]
        );
        if (trackRes.rows.length === 0) return { kind: 'INVALID_TRACK' as const };

        const progRes = await tx.query<{ id: string; name_id: string | null; code: string }>(
          `SELECT sp.id, sp.code, ti.name AS name_id
           FROM study_programs sp
           LEFT JOIN study_program_translations ti ON ti.study_program_id = sp.id AND ti.locale = 'id'
           WHERE sp.id = $1 AND sp.is_active = TRUE AND sp.deleted_at IS NULL`,
          [d.studyProgramId]
        );
        if (progRes.rows.length === 0) return { kind: 'INVALID_PROGRAM' as const };

        const existingAppRes = await tx.query<{ id: string }>(
          'SELECT id FROM applicants WHERE nik_hash = $1',
          [nikHash]
        );
        let applicantId: string;
        if (existingAppRes.rows.length > 0) {
          applicantId = existingAppRes.rows[0].id;
          const dupCheck = await tx.query<{ id: string }>(
            'SELECT id FROM applications WHERE period_id = $1 AND applicant_id = $2',
            [d.periodId, applicantId]
          );
          if (dupCheck.rows.length > 0) return { kind: 'DUPLICATE_REGISTRATION' as const };

          await tx.query(
            `UPDATE applicants
             SET full_name = $1, nik_encrypted = $2, nisn = $3, birth_place = $4,
                 birth_date = $5::date, gender = $6, origin_school = $7, phone = $8,
                 email = $9, updated_at = NOW()
             WHERE id = $10`,
            [
              d.fullName,
              nikEncrypted,
              d.nisn,
              d.birthPlace,
              d.birthDate,
              d.gender,
              d.originSchool,
              d.phone,
              d.email,
              applicantId,
            ]
          );
          await tx.query('DELETE FROM applicant_addresses WHERE applicant_id = $1', [applicantId]);
          await tx.query('DELETE FROM applicant_guardians WHERE applicant_id = $1', [applicantId]);
        } else {
          applicantId = crypto.randomUUID();
          await tx.query(
            `INSERT INTO applicants (
               id, full_name, nik_hash, nik_encrypted, nisn, birth_place, birth_date,
               gender, origin_school, phone, email
             ) VALUES ($1, $2, $3, $4, $5, $6, $7::date, $8, $9, $10, $11)`,
            [
              applicantId,
              d.fullName,
              nikHash,
              nikEncrypted,
              d.nisn,
              d.birthPlace,
              d.birthDate,
              d.gender,
              d.originSchool,
              d.phone,
              d.email,
            ]
          );
        }

        await tx.query(
          `INSERT INTO applicant_addresses (
             id, applicant_id, street, village, district, city, province, postal_code
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [
            crypto.randomUUID(),
            applicantId,
            d.address.street,
            d.address.village || null,
            d.address.district || null,
            d.address.city,
            d.address.province,
            d.address.postalCode || null,
          ]
        );

        await tx.query(
          `INSERT INTO applicant_guardians (
             id, applicant_id, relation_type, full_name, phone, occupation
           ) VALUES ($1, $2, $3, $4, $5, $6)`,
          [
            crypto.randomUUID(),
            applicantId,
            d.guardian.relationType,
            d.guardian.fullName,
            d.guardian.phone,
            d.guardian.occupation || null,
          ]
        );

        let registrationNumber = generateRegistrationNumber(periodRes.rows[0].academic_year);
        for (let attempt = 0; attempt < 5; attempt++) {
          const check = await tx.query<{ id: string }>(
            'SELECT id FROM applications WHERE registration_number = $1',
            [registrationNumber]
          );
          if (check.rows.length === 0) break;
          registrationNumber = generateRegistrationNumber(periodRes.rows[0].academic_year);
        }

        const accessCode = generateAccessCode();
        const accessCodeHash = hashToken(accessCode);
        const applicationId = crypto.randomUUID();
        const submittedAt = new Date().toISOString();

        await tx.query(
          `INSERT INTO applications (
             id, registration_number, access_code_hash, period_id, track_id,
             applicant_id, study_program_id, status, submitted_at
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'SUBMITTED', NOW())`,
          [
            applicationId,
            registrationNumber,
            accessCodeHash,
            d.periodId,
            d.trackId,
            applicantId,
            d.studyProgramId,
          ]
        );

        await tx.query(
          `INSERT INTO application_status_logs (id, application_id, from_status, to_status, note)
           VALUES ($1, $2, NULL, 'SUBMITTED', $3)`,
          [
            crypto.randomUUID(),
            applicationId,
            'Pendaftaran online berhasil dikirim oleh calon peserta didik.',
          ]
        );

        await writeAuditLog(tx, {
          action: 'ppdb.application.submitted',
          entityType: 'application',
          entityId: applicationId,
          status: 'SUCCESS',
          ...extractRequestMeta(req),
          metadata: {
            registrationNumber,
            periodId: d.periodId,
            trackId: d.trackId,
            studyProgramId: d.studyProgramId,
          },
        });

        const receipt: PpdbSubmissionReceipt = {
          applicationId,
          registrationNumber,
          accessCode,
          status: 'SUBMITTED',
          submittedAt,
          periodName: periodRes.rows[0].name,
          trackName: trackRes.rows[0].name_id,
          studyProgramName: progRes.rows[0].name_id || progRes.rows[0].code,
        };

        return { kind: 'OK' as const, receipt };
      });

      if (outcome.kind === 'PERIOD_CLOSED') {
        res.status(400).json({ error: { code: 'PERIOD_CLOSED', message: 'Periode PPDB/SPMB tidak aktif atau sudah ditutup.' } });
        return;
      }
      if (outcome.kind === 'INVALID_TRACK') {
        res.status(400).json({ error: { code: 'INVALID_TRACK', message: 'Jalur pendaftaran tidak sesuai dengan periode aktif.' } });
        return;
      }
      if (outcome.kind === 'INVALID_PROGRAM') {
        res.status(400).json({ error: { code: 'INVALID_PROGRAM', message: 'Program keahlian tidak aktif atau tidak ditemukan.' } });
        return;
      }
      if (outcome.kind === 'DUPLICATE_REGISTRATION') {
        res.status(409).json({
          error: {
            code: 'DUPLICATE_REGISTRATION',
            message: 'NIK tersebut sudah terdaftar pada periode PPDB/SPMB ini. Gunakan menu Cek Status Pendaftaran untuk melihat progres berkas Anda.',
          },
        });
        return;
      }

      res.status(201).json(outcome.receipt);
    } catch (error) {
      console.error('[ZENPRO PPDB] Public registration failed:', error);
      res.status(500).json({ error: { code: 'PPDB_REGISTER_ERROR', message: 'Gagal memproses pendaftaran PPDB/SPMB.' } });
    }
  });

  router.post('/documents', docUploadLimiter, upload.single('file'), async (req: Request, res: Response) => {
    try {
      const registrationNumber = String(req.body?.registrationNumber || '').trim().toUpperCase();
      const accessCode = String(req.body?.accessCode || '').trim().toUpperCase();
      const requirementCode = String(req.body?.requirementCode || '').trim().toUpperCase();

      if (!registrationNumber || !accessCode || !/^[A-Z0-9_-]{2,32}$/.test(requirementCode)) {
        res.status(400).json({
          error: { code: 'VALIDATION_ERROR', message: 'Nomor pendaftaran, kode akses, dan jenis berkas wajib dilengkapi.' },
        });
        return;
      }

      if (!req.file) {
        res.status(400).json({
          error: { code: 'FILE_REQUIRED', message: 'Pilih berkas PDF atau gambar (JPG/PNG/WEBP) terlebih dahulu.' },
        });
        return;
      }

      const appRes = await db.query<{ id: string; period_id: string; access_code_hash: string }>(
        'SELECT id, period_id, access_code_hash FROM applications WHERE registration_number = $1 LIMIT 1',
        [registrationNumber]
      );

      if (
        appRes.rows.length === 0 ||
        !timingSafeStringEqual(hashToken(accessCode), appRes.rows[0].access_code_hash)
      ) {
        res.status(403).json({ error: { code: 'INVALID_CREDENTIALS', message: 'Nomor pendaftaran atau kode akses tidak cocok.' } });
        return;
      }

      const validated = validateUploadedFile(req.file.buffer, req.file.originalname, req.file.mimetype);
      if (!validated.valid) {
        res.status(400).json({ error: { code: 'INVALID_FILE', message: validated.reason } });
        return;
      }
      if (!ALLOWED_APPLICANT_UPLOAD_MIMES.has(validated.detectedMime)) {
        res.status(400).json({
          error: { code: 'UNSUPPORTED_PPDB_FILE', message: 'Berkas PPDB hanya mendukung format PDF, JPG, PNG, atau WEBP.' },
        });
        return;
      }

      const appRow = appRes.rows[0];
      const mediaId = crypto.randomUUID();
      const docId = crypto.randomUUID();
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
            'DELETE FROM application_documents WHERE application_id = $1 AND requirement_code = $2',
            [appRow.id, requirementCode]
          );

          await tx.query(
            `INSERT INTO application_documents (
               id, application_id, requirement_code, media_asset_id, verification_status
             ) VALUES ($1, $2, $3, $4, 'PENDING')`,
            [docId, appRow.id, requirementCode, mediaId]
          );

          await writeAuditLog(tx, {
            action: 'ppdb.document.uploaded',
            entityType: 'application_document',
            entityId: docId,
            status: 'SUCCESS',
            ...extractRequestMeta(req),
            metadata: {
              registrationNumber,
              requirementCode,
              mimeType: validated.detectedMime,
              sizeBytes: req.file!.buffer.length,
              visibility: 'PRIVATE',
            },
          });
        });
      } catch (dbErr) {
        await storage.remove(storageKey);
        throw dbErr;
      }

      res.status(201).json({
        id: docId,
        requirementCode,
        originalName: validated.safeOriginalFilename,
        mimeType: validated.detectedMime,
        sizeBytes: req.file.buffer.length,
        verificationStatus: 'PENDING',
      });
    } catch (error) {
      console.error('[ZENPRO PPDB] Applicant document upload failed:', error);
      res.status(500).json({ error: { code: 'PPDB_UPLOAD_ERROR', message: 'Gagal mengunggah berkas persyaratan.' } });
    }
  });

  router.post('/status', statusLimiter, async (req: Request, res: Response) => {
    const parsed = publicStatusSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: 'Masukkan Nomor Pendaftaran dan Kode Akses yang valid.' },
      });
      return;
    }

    const regNo = parsed.data.registrationNumber.toUpperCase();
    const accessCode = parsed.data.accessCode.toUpperCase();

    try {
      const appRes = await db.query<{
        id: string;
        registration_number: string;
        access_code_hash: string;
        status: string;
        submitted_at: Date | string | null;
        updated_at: Date | string;
        applicant_name: string;
        period_name: string;
        academic_year: string;
        track_name: string;
        program_code: string;
        program_name: string | null;
      }>(
        `SELECT a.id, a.registration_number, a.access_code_hash, a.status, a.submitted_at, a.updated_at,
                ap.full_name AS applicant_name,
                p.name AS period_name, p.academic_year,
                t.name_id AS track_name,
                sp.code AS program_code, ti.name AS program_name
         FROM applications a
         JOIN applicants ap ON ap.id = a.applicant_id
         JOIN admission_periods p ON p.id = a.period_id
         JOIN admission_tracks t ON t.id = a.track_id
         JOIN study_programs sp ON sp.id = a.study_program_id
         LEFT JOIN study_program_translations ti ON ti.study_program_id = sp.id AND ti.locale = 'id'
         WHERE a.registration_number = $1
         LIMIT 1`,
        [regNo]
      );

      if (
        appRes.rows.length === 0 ||
        !timingSafeStringEqual(hashToken(accessCode), appRes.rows[0].access_code_hash)
      ) {
        res.status(404).json({
          error: {
            code: 'APPLICATION_NOT_FOUND',
            message: 'Data pendaftaran tidak ditemukan. Periksa kembali Nomor Pendaftaran dan Kode Akses Anda.',
          },
        });
        return;
      }

      const row = appRes.rows[0];
      const [docsRes, logsRes] = await Promise.all([
        db.query<{
          id: string;
          requirement_code: string;
          original_name: string;
          verification_status: string;
          reviewer_note: string | null;
          uploaded_at: Date | string;
        }>(
          `SELECT d.id, d.requirement_code, m.original_filename AS original_name, d.verification_status, d.reviewer_note, d.uploaded_at
           FROM application_documents d
           JOIN media_assets m ON m.id = d.media_asset_id
           WHERE d.application_id = $1
           ORDER BY d.uploaded_at DESC`,
          [row.id]
        ),
        db.query<{
          id: string;
          from_status: string | null;
          to_status: string;
          note: string | null;
          created_at: Date | string;
        }>(
          `SELECT id, from_status, to_status, note, created_at
           FROM application_status_logs
           WHERE application_id = $1
           ORDER BY created_at DESC`,
          [row.id]
        ),
      ]);

      const result: PublicPpdbStatusResult = {
        registrationNumber: row.registration_number,
        maskedApplicantName: maskFullName(row.applicant_name),
        periodName: row.period_name,
        academicYear: row.academic_year,
        trackName: row.track_name,
        studyProgramName: row.program_name || row.program_code,
        status: row.status as PpdbApplicationStatus,
        submittedAt: row.submitted_at ? new Date(row.submitted_at).toISOString() : null,
        updatedAt: new Date(row.updated_at).toISOString(),
        documents: docsRes.rows.map((d) => ({
          id: d.id,
          requirementCode: d.requirement_code,
          originalName: d.original_name,
          verificationStatus: d.verification_status as DocumentVerificationStatus,
          reviewerNote: d.reviewer_note,
          uploadedAt: new Date(d.uploaded_at).toISOString(),
        })),
        statusHistory: logsRes.rows.map((l) => ({
          id: l.id,
          fromStatus: l.from_status,
          toStatus: l.to_status,
          note: l.note,
          createdAt: new Date(l.created_at).toISOString(),
        })),
      };

      res.json(result);
    } catch (error) {
      console.error('[ZENPRO PPDB] Public status check failed:', error);
      res.status(500).json({ error: { code: 'PPDB_STATUS_ERROR', message: 'Gagal memeriksa status pendaftaran.' } });
    }
  });

  return router;
}

export function createAdminPpdbRouter(db: DbClient, config: AppConfig): Router {
  const router = Router();
  const storage = new LocalStorageDriver(config.storageLocalRoot);

  router.use(requireAuth(db));
  router.use(requireCsrf(db));

  router.get('/periods', requirePermission(db, 'ppdb.read'), async (_req: AuthenticatedRequest, res) => {
    try {
      const [periodsRes, tracksRes, reqsRes, annRes, countsRes] = await Promise.all([
        db.query<{
          id: string;
          academic_year: string;
          name: string;
          start_date: Date | string;
          end_date: Date | string;
          is_active: boolean;
        }>('SELECT id, academic_year, name, start_date, end_date, is_active FROM admission_periods ORDER BY is_active DESC, start_date DESC'),
        db.query<{
          id: string;
          period_id: string;
          code: string;
          name_id: string;
          name_en: string;
          description: string | null;
          quota: number | null;
        }>('SELECT id, period_id, code, name_id, name_en, description, quota FROM admission_tracks ORDER BY code ASC'),
        db.query<{
          id: string;
          period_id: string;
          code: string;
          label_id: string;
          label_en: string;
          is_required: boolean;
          allowed_mime: string | null;
          max_size_kb: number | null;
        }>('SELECT id, period_id, code, label_id, label_en, is_required, allowed_mime, max_size_kb FROM admission_requirements ORDER BY is_required DESC, code ASC'),
        db.query<{
          id: string;
          period_id: string;
          title_id: string;
          title_en: string;
          body_id: string;
          body_en: string;
          is_published: boolean;
          published_at: Date | string | null;
          created_at: Date | string;
        }>('SELECT id, period_id, title_id, title_en, body_id, body_en, is_published, published_at, created_at FROM admission_announcements ORDER BY created_at DESC'),
        db.query<{ period_id: string; count: string }>(
          'SELECT period_id, COUNT(*)::text AS count FROM applications GROUP BY period_id'
        ),
      ]);

      const countMap = new Map(countsRes.rows.map((r) => [r.period_id, Number.parseInt(r.count, 10)]));
      const items: AdmissionPeriodItem[] = periodsRes.rows.map((p) => ({
        id: p.id,
        academicYear: p.academic_year,
        name: p.name,
        startDate: toIsoDate(p.start_date),
        endDate: toIsoDate(p.end_date),
        isActive: p.is_active,
        applicationCount: countMap.get(p.id) || 0,
        tracks: tracksRes.rows
          .filter((t) => t.period_id === p.id)
          .map((t) => ({
            id: t.id,
            periodId: t.period_id,
            code: t.code,
            nameId: t.name_id,
            nameEn: t.name_en,
            description: t.description,
            quota: t.quota,
          })),
        requirements: reqsRes.rows
          .filter((r) => r.period_id === p.id)
          .map((r) => ({
            id: r.id,
            periodId: r.period_id,
            code: r.code,
            labelId: r.label_id,
            labelEn: r.label_en,
            isRequired: r.is_required,
            allowedMime: r.allowed_mime,
            maxSizeKb: r.max_size_kb,
          })),
        announcements: annRes.rows
          .filter((a) => a.period_id === p.id)
          .map((a) => ({
            id: a.id,
            periodId: a.period_id,
            titleId: a.title_id,
            titleEn: a.title_en,
            bodyId: a.body_id,
            bodyEn: a.body_en,
            isPublished: a.is_published,
            publishedAt: a.published_at ? new Date(a.published_at).toISOString() : null,
            createdAt: new Date(a.created_at).toISOString(),
          })),
      }));

      res.json({ items });
    } catch (error) {
      console.error('[ZENPRO PPDB ADMIN] List periods failed:', error);
      res.status(500).json({ error: { code: 'PPDB_PERIODS_ERROR', message: 'Gagal memuat periode PPDB.' } });
    }
  });

  router.post('/periods', requirePermission(db, 'ppdb.manage'), async (req: AuthenticatedRequest, res) => {
    const parsed = createPeriodSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Data periode PPDB tidak valid.' } });
      return;
    }

    const d = parsed.data;
    const actor = req.auth!.user;
    const id = crypto.randomUUID();
    try {
      await db.transaction(async (tx) => {
        if (d.isActive) {
          await tx.query('UPDATE admission_periods SET is_active = FALSE WHERE is_active = TRUE');
        }
        await tx.query(
          `INSERT INTO admission_periods (id, academic_year, name, start_date, end_date, is_active)
           VALUES ($1, $2, $3, $4::date, $5::date, $6)`,
          [id, d.academicYear, d.name, d.startDate, d.endDate, d.isActive]
        );
        await writeAuditLog(tx, {
          actorUserId: actor.id,
          actorEmail: actor.email,
          action: 'ppdb.period.create',
          entityType: 'admission_period',
          entityId: id,
          status: 'SUCCESS',
          ...extractRequestMeta(req),
          metadata: { academicYear: d.academicYear, name: d.name, isActive: d.isActive },
        });
      });
      res.status(201).json({ id, ...d });
    } catch (error) {
      console.error('[ZENPRO PPDB ADMIN] Create period failed:', error);
      res.status(500).json({ error: { code: 'PPDB_PERIOD_CREATE_ERROR', message: 'Gagal membuat periode PPDB.' } });
    }
  });

  router.patch('/periods/:id', requirePermission(db, 'ppdb.manage'), async (req: AuthenticatedRequest, res) => {
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: { code: 'INVALID_ID', message: 'ID periode tidak valid.' } });
      return;
    }
    const parsed = updatePeriodSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Data tidak valid.' } });
      return;
    }

    const d = parsed.data;
    const actor = req.auth!.user;
    try {
      const ok = await db.transaction(async (tx) => {
        const exists = await tx.query<{ id: string }>('SELECT id FROM admission_periods WHERE id = $1', [idCheck.data]);
        if (exists.rows.length === 0) return false;
        if (d.isActive === true) {
          await tx.query('UPDATE admission_periods SET is_active = FALSE WHERE id <> $1', [idCheck.data]);
        }
        await tx.query(
          `UPDATE admission_periods
           SET academic_year = COALESCE($1, academic_year),
               name = COALESCE($2, name),
               start_date = COALESCE($3::date, start_date),
               end_date = COALESCE($4::date, end_date),
               is_active = COALESCE($5, is_active),
               updated_at = NOW()
           WHERE id = $6`,
          [d.academicYear ?? null, d.name ?? null, d.startDate ?? null, d.endDate ?? null, d.isActive ?? null, idCheck.data]
        );
        await writeAuditLog(tx, {
          actorUserId: actor.id,
          actorEmail: actor.email,
          action: 'ppdb.period.update',
          entityType: 'admission_period',
          entityId: idCheck.data,
          status: 'SUCCESS',
          ...extractRequestMeta(req),
          metadata: d,
        });
        return true;
      });
      if (!ok) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Periode PPDB tidak ditemukan.' } });
        return;
      }
      res.json({ ok: true, id: idCheck.data });
    } catch (error) {
      console.error('[ZENPRO PPDB ADMIN] Update period failed:', error);
      res.status(500).json({ error: { code: 'PPDB_PERIOD_UPDATE_ERROR', message: 'Gagal memperbarui periode PPDB.' } });
    }
  });

  router.post('/periods/:periodId/tracks', requirePermission(db, 'ppdb.manage'), async (req: AuthenticatedRequest, res) => {
    const periodCheck = uuidSchema.safeParse(req.params.periodId);
    if (!periodCheck.success) {
      res.status(400).json({ error: { code: 'INVALID_ID', message: 'ID periode tidak valid.' } });
      return;
    }
    const parsed = createTrackSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Data jalur tidak valid.' } });
      return;
    }

    const d = parsed.data;
    const actor = req.auth!.user;
    const id = crypto.randomUUID();
    try {
      await db.query(
        `INSERT INTO admission_tracks (id, period_id, code, name_id, name_en, description, quota)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [id, periodCheck.data, d.code, d.nameId, d.nameEn, d.description ?? null, d.quota ?? null]
      );
      await writeAuditLog(db, {
        actorUserId: actor.id,
        actorEmail: actor.email,
        action: 'ppdb.track.create',
        entityType: 'admission_track',
        entityId: id,
        status: 'SUCCESS',
        ...extractRequestMeta(req),
        metadata: { periodId: periodCheck.data, code: d.code, quota: d.quota ?? null },
      });
      res.status(201).json({ id, periodId: periodCheck.data, ...d });
    } catch (error) {
      console.error('[ZENPRO PPDB ADMIN] Create track failed:', error);
      res.status(409).json({ error: { code: 'TRACK_CREATE_ERROR', message: 'Gagal menambahkan jalur (kode jalur mungkin sudah digunakan).' } });
    }
  });

  router.delete('/tracks/:id', requirePermission(db, 'ppdb.manage'), async (req: AuthenticatedRequest, res) => {
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: { code: 'INVALID_ID', message: 'ID jalur tidak valid.' } });
      return;
    }
    const refCount = await db.query<{ count: string }>(
      'SELECT COUNT(*)::text AS count FROM applications WHERE track_id = $1',
      [idCheck.data]
    );
    if (Number.parseInt(refCount.rows[0]?.count || '0', 10) > 0) {
      res.status(409).json({ error: { code: 'TRACK_IN_USE', message: 'Jalur tidak dapat dihapus karena sudah memiliki pendaftar.' } });
      return;
    }
    await db.query('DELETE FROM admission_tracks WHERE id = $1', [idCheck.data]);
    res.json({ ok: true });
  });

  router.post('/periods/:periodId/requirements', requirePermission(db, 'ppdb.manage'), async (req: AuthenticatedRequest, res) => {
    const periodCheck = uuidSchema.safeParse(req.params.periodId);
    if (!periodCheck.success) {
      res.status(400).json({ error: { code: 'INVALID_ID', message: 'ID periode tidak valid.' } });
      return;
    }
    const parsed = createRequirementSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Data persyaratan berkas tidak valid.' } });
      return;
    }

    const d = parsed.data;
    const id = crypto.randomUUID();
    try {
      await db.query(
        `INSERT INTO admission_requirements (id, period_id, code, label_id, label_en, is_required, allowed_mime, max_size_kb)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [id, periodCheck.data, d.code, d.labelId, d.labelEn, d.isRequired, d.allowedMime, d.maxSizeKb]
      );
      res.status(201).json({ id, periodId: periodCheck.data, ...d });
    } catch (error) {
      console.error('[ZENPRO PPDB ADMIN] Create requirement failed:', error);
      res.status(409).json({ error: { code: 'REQUIREMENT_CREATE_ERROR', message: 'Gagal menambahkan persyaratan berkas (kode mungkin duplikat).' } });
    }
  });

  router.delete('/requirements/:id', requirePermission(db, 'ppdb.manage'), async (req: AuthenticatedRequest, res) => {
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: { code: 'INVALID_ID', message: 'ID persyaratan tidak valid.' } });
      return;
    }
    await db.query('DELETE FROM admission_requirements WHERE id = $1', [idCheck.data]);
    res.json({ ok: true });
  });

  router.post('/periods/:periodId/announcements', requirePermission(db, 'ppdb.manage'), async (req: AuthenticatedRequest, res) => {
    const periodCheck = uuidSchema.safeParse(req.params.periodId);
    if (!periodCheck.success) {
      res.status(400).json({ error: { code: 'INVALID_ID', message: 'ID periode tidak valid.' } });
      return;
    }
    const parsed = createAnnouncementSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Data pengumuman tidak valid.' } });
      return;
    }
    const d = parsed.data;
    const id = crypto.randomUUID();
    await db.query(
      `INSERT INTO admission_announcements (id, period_id, title_id, title_en, body_id, body_en, is_published, published_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, CASE WHEN $7 = TRUE THEN NOW() ELSE NULL END)`,
      [id, periodCheck.data, d.titleId, d.titleEn, d.bodyId, d.bodyEn, d.isPublished]
    );
    res.status(201).json({ id, periodId: periodCheck.data, ...d });
  });

  router.patch('/announcements/:id', requirePermission(db, 'ppdb.manage'), async (req: AuthenticatedRequest, res) => {
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: { code: 'INVALID_ID', message: 'ID pengumuman tidak valid.' } });
      return;
    }
    const parsed = updateAnnouncementSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Data pengumuman tidak valid.' } });
      return;
    }
    const d = parsed.data;
    await db.query(
      `UPDATE admission_announcements
       SET title_id = COALESCE($1, title_id),
           title_en = COALESCE($2, title_en),
           body_id = COALESCE($3, body_id),
           body_en = COALESCE($4, body_en),
           is_published = COALESCE($5, is_published),
           published_at = CASE WHEN $5 = TRUE AND published_at IS NULL THEN NOW() ELSE published_at END
       WHERE id = $6`,
      [d.titleId ?? null, d.titleEn ?? null, d.bodyId ?? null, d.bodyEn ?? null, d.isPublished ?? null, idCheck.data]
    );
    res.json({ ok: true });
  });

  router.get('/applications', requirePermission(db, 'ppdb.read'), async (req: AuthenticatedRequest, res) => {
    try {
      const periodId = typeof req.query.periodId === 'string' && req.query.periodId ? req.query.periodId : null;
      const status = typeof req.query.status === 'string' && req.query.status ? req.query.status : null;
      const studyProgramId =
        typeof req.query.studyProgramId === 'string' && req.query.studyProgramId
          ? req.query.studyProgramId
          : null;
      const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

      const params: unknown[] = [];
      const where: string[] = ['1=1'];
      if (periodId) {
        params.push(periodId);
        where.push(`a.period_id = $${params.length}`);
      }
      if (status) {
        params.push(status);
        where.push(`a.status = $${params.length}`);
      }
      if (studyProgramId) {
        params.push(studyProgramId);
        where.push(`a.study_program_id = $${params.length}`);
      }
      if (search) {
        params.push(`%${search}%`);
        where.push(
          `(a.registration_number ILIKE $${params.length} OR ap.full_name ILIKE $${params.length} OR COALESCE(ap.nisn,'') ILIKE $${params.length} OR COALESCE(ap.origin_school,'') ILIKE $${params.length})`
        );
      }

      const rowsRes = await db.query<{
        id: string;
        registration_number: string;
        status: string;
        submitted_at: Date | string | null;
        updated_at: Date | string;
        period_id: string;
        period_name: string;
        academic_year: string;
        track_id: string;
        track_name: string;
        study_program_id: string;
        program_code: string;
        program_name: string | null;
        applicant_name: string;
        nisn: string | null;
        origin_school: string | null;
        phone: string | null;
        doc_count: string;
        approved_doc_count: string;
      }>(
        `SELECT a.id, a.registration_number, a.status, a.submitted_at, a.updated_at,
                a.period_id, p.name AS period_name, p.academic_year,
                a.track_id, t.name_id AS track_name,
                a.study_program_id, sp.code AS program_code, ti.name AS program_name,
                ap.full_name AS applicant_name, ap.nisn, ap.origin_school, ap.phone,
                (SELECT COUNT(*)::text FROM application_documents d WHERE d.application_id = a.id) AS doc_count,
                (SELECT COUNT(*)::text FROM application_documents d WHERE d.application_id = a.id AND d.verification_status = 'APPROVED') AS approved_doc_count
         FROM applications a
         JOIN applicants ap ON ap.id = a.applicant_id
         JOIN admission_periods p ON p.id = a.period_id
         JOIN admission_tracks t ON t.id = a.track_id
         JOIN study_programs sp ON sp.id = a.study_program_id
         LEFT JOIN study_program_translations ti ON ti.study_program_id = sp.id AND ti.locale = 'id'
         WHERE ${where.join(' AND ')}
         ORDER BY a.submitted_at DESC NULLS LAST, a.created_at DESC
         LIMIT 200`,
        params
      );

      const summaryRes = await db.query<{ status: string; count: string }>(
        periodId
          ? 'SELECT status, COUNT(*)::text AS count FROM applications WHERE period_id = $1 GROUP BY status'
          : 'SELECT status, COUNT(*)::text AS count FROM applications GROUP BY status',
        periodId ? [periodId] : []
      );

      const byStatus: Record<string, number> = {};
      let total = 0;
      for (const row of summaryRes.rows) {
        const n = Number.parseInt(row.count, 10);
        byStatus[row.status] = n;
        total += n;
      }

      const items: AdminPpdbApplicationListItem[] = rowsRes.rows.map((r) => ({
        id: r.id,
        registrationNumber: r.registration_number,
        status: r.status as PpdbApplicationStatus,
        submittedAt: r.submitted_at ? new Date(r.submitted_at).toISOString() : null,
        updatedAt: new Date(r.updated_at).toISOString(),
        periodId: r.period_id,
        periodName: r.period_name,
        academicYear: r.academic_year,
        trackId: r.track_id,
        trackName: r.track_name,
        studyProgramId: r.study_program_id,
        studyProgramCode: r.program_code,
        studyProgramName: r.program_name || r.program_code,
        applicantName: r.applicant_name,
        nisn: r.nisn,
        originSchool: r.origin_school,
        phone: r.phone,
        documentCount: Number.parseInt(r.doc_count || '0', 10),
        approvedDocumentCount: Number.parseInt(r.approved_doc_count || '0', 10),
      }));

      res.json({ items, summary: { total, byStatus } });
    } catch (error) {
      console.error('[ZENPRO PPDB ADMIN] List applications failed:', error);
      res.status(500).json({ error: { code: 'PPDB_LIST_ERROR', message: 'Gagal memuat daftar pendaftar PPDB.' } });
    }
  });

  router.get('/applications/:id', requirePermission(db, 'ppdb.read'), async (req: AuthenticatedRequest, res) => {
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: { code: 'INVALID_ID', message: 'ID pendaftar tidak valid.' } });
      return;
    }

    try {
      const appRes = await db.query<{
        id: string;
        registration_number: string;
        status: string;
        submitted_at: Date | string | null;
        created_at: Date | string;
        updated_at: Date | string;
        period_id: string;
        period_name: string;
        academic_year: string;
        track_id: string;
        track_code: string;
        track_name: string;
        program_id: string;
        program_code: string;
        program_name: string | null;
        applicant_id: string;
        full_name: string;
        nik_encrypted: string;
        nisn: string | null;
        birth_place: string | null;
        birth_date: Date | string | null;
        gender: string | null;
        origin_school: string | null;
        phone: string | null;
        email: string | null;
      }>(
        `SELECT a.id, a.registration_number, a.status, a.submitted_at, a.created_at, a.updated_at,
                p.id AS period_id, p.name AS period_name, p.academic_year,
                t.id AS track_id, t.code AS track_code, t.name_id AS track_name,
                sp.id AS program_id, sp.code AS program_code, ti.name AS program_name,
                ap.id AS applicant_id, ap.full_name, ap.nik_encrypted, ap.nisn, ap.birth_place,
                ap.birth_date, ap.gender, ap.origin_school, ap.phone, ap.email
         FROM applications a
         JOIN applicants ap ON ap.id = a.applicant_id
         JOIN admission_periods p ON p.id = a.period_id
         JOIN admission_tracks t ON t.id = a.track_id
         JOIN study_programs sp ON sp.id = a.study_program_id
         LEFT JOIN study_program_translations ti ON ti.study_program_id = sp.id AND ti.locale = 'id'
         WHERE a.id = $1
         LIMIT 1`,
        [idCheck.data]
      );

      if (appRes.rows.length === 0) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Data pendaftar tidak ditemukan.' } });
        return;
      }

      const r = appRes.rows[0];
      let nikMasked = '****************';
      try {
        nikMasked = maskNik(decryptSensitiveField(r.nik_encrypted, config.sessionSecret));
      } catch {
        nikMasked = '****************';
      }

      const [addrRes, guardRes, docsRes, logsRes] = await Promise.all([
        db.query<{
          street: string | null;
          village: string | null;
          district: string | null;
          city: string | null;
          province: string | null;
          postal_code: string | null;
        }>(
          'SELECT street, village, district, city, province, postal_code FROM applicant_addresses WHERE applicant_id = $1 LIMIT 1',
          [r.applicant_id]
        ),
        db.query<{
          relation_type: string;
          full_name: string;
          phone: string | null;
          occupation: string | null;
        }>(
          'SELECT relation_type, full_name, phone, occupation FROM applicant_guardians WHERE applicant_id = $1 LIMIT 1',
          [r.applicant_id]
        ),
        db.query<{
          id: string;
          requirement_code: string;
          media_asset_id: string;
          original_name: string;
          mime_type: string;
          size_bytes: number;
          verification_status: string;
          reviewer_note: string | null;
          uploaded_at: Date | string;
        }>(
          `SELECT d.id, d.requirement_code, d.media_asset_id, m.original_filename AS original_name, m.mime_type, m.size_bytes,
                  d.verification_status, d.reviewer_note, d.uploaded_at
           FROM application_documents d
           JOIN media_assets m ON m.id = d.media_asset_id
           WHERE d.application_id = $1
           ORDER BY d.uploaded_at DESC`,
          [r.id]
        ),
        db.query<{
          id: string;
          from_status: string | null;
          to_status: string;
          changed_by_name: string | null;
          note: string | null;
          created_at: Date | string;
        }>(
          `SELECT l.id, l.from_status, l.to_status, u.full_name AS changed_by_name, l.note, l.created_at
           FROM application_status_logs l
           LEFT JOIN users u ON u.id = l.changed_by_id
           WHERE l.application_id = $1
           ORDER BY l.created_at DESC`,
          [r.id]
        ),
      ]);

      const actor = req.auth!.user;
      await writeAuditLog(db, {
        actorUserId: actor.id,
        actorEmail: actor.email,
        action: 'ppdb.application.viewed',
        entityType: 'application',
        entityId: r.id,
        status: 'SUCCESS',
        ...extractRequestMeta(req),
        metadata: { registrationNumber: r.registration_number },
      });

      const detail: AdminPpdbApplicationDetail = {
        id: r.id,
        registrationNumber: r.registration_number,
        status: r.status as PpdbApplicationStatus,
        submittedAt: r.submitted_at ? new Date(r.submitted_at).toISOString() : null,
        createdAt: new Date(r.created_at).toISOString(),
        updatedAt: new Date(r.updated_at).toISOString(),
        period: { id: r.period_id, name: r.period_name, academicYear: r.academic_year },
        track: { id: r.track_id, code: r.track_code, nameId: r.track_name },
        studyProgram: { id: r.program_id, code: r.program_code, nameId: r.program_name || r.program_code },
        applicant: {
          id: r.applicant_id,
          fullName: r.full_name,
          nikMasked,
          nisn: r.nisn,
          birthPlace: r.birth_place,
          birthDate: toIsoDate(r.birth_date) || null,
          gender: r.gender,
          originSchool: r.origin_school,
          phone: r.phone,
          email: r.email,
        },
        address: addrRes.rows[0]
          ? {
              street: addrRes.rows[0].street,
              village: addrRes.rows[0].village,
              district: addrRes.rows[0].district,
              city: addrRes.rows[0].city,
              province: addrRes.rows[0].province,
              postalCode: addrRes.rows[0].postal_code,
            }
          : null,
        guardian: guardRes.rows[0]
          ? {
              relationType: guardRes.rows[0].relation_type,
              fullName: guardRes.rows[0].full_name,
              phone: guardRes.rows[0].phone,
              occupation: guardRes.rows[0].occupation,
            }
          : null,
        documents: docsRes.rows.map((d) => ({
          id: d.id,
          requirementCode: d.requirement_code,
          mediaAssetId: d.media_asset_id,
          originalName: d.original_name,
          mimeType: d.mime_type,
          sizeBytes: d.size_bytes,
          verificationStatus: d.verification_status as DocumentVerificationStatus,
          reviewerNote: d.reviewer_note,
          uploadedAt: new Date(d.uploaded_at).toISOString(),
        })),
        statusHistory: logsRes.rows.map((l) => ({
          id: l.id,
          fromStatus: l.from_status,
          toStatus: l.to_status,
          changedByName: l.changed_by_name,
          note: l.note,
          createdAt: new Date(l.created_at).toISOString(),
        })),
      };

      res.json(detail);
    } catch (error) {
      console.error('[ZENPRO PPDB ADMIN] Get detail failed:', error);
      res.status(500).json({ error: { code: 'PPDB_DETAIL_ERROR', message: 'Gagal memuat detail pendaftar.' } });
    }
  });

  router.get(
    '/applications/:id/documents/:docId/download',
    requirePermission(db, 'ppdb.read'),
    async (req: AuthenticatedRequest, res) => {
      const appIdCheck = uuidSchema.safeParse(req.params.id);
      const docIdCheck = uuidSchema.safeParse(req.params.docId);
      if (!appIdCheck.success || !docIdCheck.success) {
        res.status(400).json({ error: { code: 'INVALID_ID', message: 'ID berkas tidak valid.' } });
        return;
      }

      try {
        const docRes = await db.query<{
          id: string;
          requirement_code: string;
          storage_key: string;
          original_name: string;
          mime_type: string;
        }>(
          `SELECT d.id, d.requirement_code, m.storage_key, m.original_filename AS original_name, m.mime_type
           FROM application_documents d
           JOIN media_assets m ON m.id = d.media_asset_id
           WHERE d.id = $1 AND d.application_id = $2
           LIMIT 1`,
          [docIdCheck.data, appIdCheck.data]
        );
        if (docRes.rows.length === 0) {
          res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Berkas pendaftar tidak ditemukan.' } });
          return;
        }

        const doc = docRes.rows[0];
        const data = await storage.read(doc.storage_key);

        const actor = req.auth!.user;
        await writeAuditLog(db, {
          actorUserId: actor.id,
          actorEmail: actor.email,
          action: 'ppdb.document.downloaded',
          entityType: 'application_document',
          entityId: doc.id,
          status: 'SUCCESS',
          ...extractRequestMeta(req),
          metadata: { applicationId: appIdCheck.data, requirementCode: doc.requirement_code },
        });

        res.setHeader('Content-Type', doc.mime_type);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'private, no-store');
        res.setHeader('Content-Disposition', `attachment; filename="${doc.original_name.replace(/"/g, '')}"`);
        res.send(data);
      } catch (error) {
        console.error('[ZENPRO PPDB ADMIN] Private doc download failed:', error);
        res.status(500).json({ error: { code: 'PPDB_DOC_DOWNLOAD_ERROR', message: 'Gagal mengunduh berkas privat.' } });
      }
    }
  );

  router.patch(
    '/applications/:id/documents/:docId',
    requirePermission(db, 'ppdb.verify'),
    async (req: AuthenticatedRequest, res) => {
      const appIdCheck = uuidSchema.safeParse(req.params.id);
      const docIdCheck = uuidSchema.safeParse(req.params.docId);
      if (!appIdCheck.success || !docIdCheck.success) {
        res.status(400).json({ error: { code: 'INVALID_ID', message: 'ID berkas tidak valid.' } });
        return;
      }
      const parsed = verifyDocumentSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Status verifikasi berkas tidak valid.' } });
        return;
      }

      const actor = req.auth!.user;
      const updated = await db.query<{ id: string; requirement_code: string }>(
        `UPDATE application_documents
         SET verification_status = $1, reviewer_note = $2
         WHERE id = $3 AND application_id = $4
         RETURNING id, requirement_code`,
        [parsed.data.verificationStatus, parsed.data.reviewerNote || null, docIdCheck.data, appIdCheck.data]
      );
      if (updated.rows.length === 0) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Berkas tidak ditemukan.' } });
        return;
      }

      await writeAuditLog(db, {
        actorUserId: actor.id,
        actorEmail: actor.email,
        action: 'ppdb.document.verify',
        entityType: 'application_document',
        entityId: docIdCheck.data,
        status: 'SUCCESS',
        ...extractRequestMeta(req),
        metadata: {
          applicationId: appIdCheck.data,
          requirementCode: updated.rows[0].requirement_code,
          verificationStatus: parsed.data.verificationStatus,
        },
      });

      res.json({ ok: true, id: docIdCheck.data, verificationStatus: parsed.data.verificationStatus });
    }
  );

  router.patch('/applications/:id/status', requirePermission(db, 'ppdb.verify'), async (req: AuthenticatedRequest, res) => {
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: { code: 'INVALID_ID', message: 'ID pendaftar tidak valid.' } });
      return;
    }
    const parsed = updateApplicationStatusSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Status pendaftaran tidak valid.' } });
      return;
    }

    const actor = req.auth!.user;
    try {
      const result = await db.transaction(async (tx) => {
        const existing = await tx.query<{ id: string; status: string; registration_number: string }>(
          'SELECT id, status, registration_number FROM applications WHERE id = $1',
          [idCheck.data]
        );
        if (existing.rows.length === 0) return null;

        const prevStatus = existing.rows[0].status;
        await tx.query('UPDATE applications SET status = $1, updated_at = NOW() WHERE id = $2', [
          parsed.data.status,
          idCheck.data,
        ]);
        await tx.query(
          `INSERT INTO application_status_logs (id, application_id, from_status, to_status, changed_by_id, note)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [crypto.randomUUID(), idCheck.data, prevStatus, parsed.data.status, actor.id, parsed.data.note || null]
        );
        await writeAuditLog(tx, {
          actorUserId: actor.id,
          actorEmail: actor.email,
          action: 'ppdb.application.status_update',
          entityType: 'application',
          entityId: idCheck.data,
          status: 'SUCCESS',
          ...extractRequestMeta(req),
          metadata: {
            registrationNumber: existing.rows[0].registration_number,
            fromStatus: prevStatus,
            toStatus: parsed.data.status,
          },
        });
        return { id: idCheck.data, status: parsed.data.status };
      });

      if (!result) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Data pendaftar tidak ditemukan.' } });
        return;
      }
      res.json({ ok: true, ...result });
    } catch (error) {
      console.error('[ZENPRO PPDB ADMIN] Status update failed:', error);
      res.status(500).json({ error: { code: 'PPDB_STATUS_UPDATE_ERROR', message: 'Gagal memperbarui status pendaftaran.' } });
    }
  });

  router.get('/export.csv', requirePermission(db, 'ppdb.manage'), async (req: AuthenticatedRequest, res) => {
    try {
      const periodId = typeof req.query.periodId === 'string' && req.query.periodId ? req.query.periodId : null;
      const status = typeof req.query.status === 'string' && req.query.status ? req.query.status : null;

      const params: unknown[] = [];
      const where: string[] = ['1=1'];
      if (periodId) {
        params.push(periodId);
        where.push(`a.period_id = $${params.length}`);
      }
      if (status) {
        params.push(status);
        where.push(`a.status = $${params.length}`);
      }

      const rowsRes = await db.query<{
        registration_number: string;
        status: string;
        submitted_at: Date | string | null;
        period_name: string;
        academic_year: string;
        track_name: string;
        program_code: string;
        program_name: string | null;
        full_name: string;
        nik_encrypted: string;
        nisn: string | null;
        gender: string | null;
        origin_school: string | null;
        phone: string | null;
      }>(
        `SELECT a.registration_number, a.status, a.submitted_at,
                p.name AS period_name, p.academic_year,
                t.name_id AS track_name,
                sp.code AS program_code, ti.name AS program_name,
                ap.full_name, ap.nik_encrypted, ap.nisn, ap.gender, ap.origin_school, ap.phone
         FROM applications a
         JOIN applicants ap ON ap.id = a.applicant_id
         JOIN admission_periods p ON p.id = a.period_id
         JOIN admission_tracks t ON t.id = a.track_id
         JOIN study_programs sp ON sp.id = a.study_program_id
         LEFT JOIN study_program_translations ti ON ti.study_program_id = sp.id AND ti.locale = 'id'
         WHERE ${where.join(' AND ')}
         ORDER BY a.submitted_at DESC NULLS LAST`,
        params
      );

      const header = [
        'Nomor Pendaftaran',
        'Tahun Ajaran',
        'Periode',
        'Jalur',
        'Program Keahlian',
        'Nama Lengkap',
        'NIK (Tersamar)',
        'NISN',
        'L/P',
        'Asal Sekolah',
        'Telepon',
        'Status',
        'Tanggal Daftar',
      ];

      const lines = [header.map(escapeCsvCell).join(',')];
      for (const r of rowsRes.rows) {
        let masked = '****************';
        try {
          masked = maskNik(decryptSensitiveField(r.nik_encrypted, config.sessionSecret));
        } catch {
          masked = '****************';
        }
        lines.push(
          [
            r.registration_number,
            r.academic_year,
            r.period_name,
            r.track_name,
            r.program_name || r.program_code,
            r.full_name,
            masked,
            r.nisn || '',
            r.gender || '',
            r.origin_school || '',
            r.phone || '',
            r.status,
            r.submitted_at ? new Date(r.submitted_at).toISOString() : '',
          ]
            .map(escapeCsvCell)
            .join(',')
        );
      }

      const actor = req.auth!.user;
      await writeAuditLog(db, {
        actorUserId: actor.id,
        actorEmail: actor.email,
        action: 'ppdb.export.csv',
        entityType: 'application',
        status: 'SUCCESS',
        ...extractRequestMeta(req),
        metadata: { rowCount: rowsRes.rows.length, periodId, status },
      });

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Disposition', 'attachment; filename="ppdb-applicants-export.csv"');
      res.send(`\uFEFF${lines.join('\r\n')}`);
    } catch (error) {
      console.error('[ZENPRO PPDB ADMIN] CSV export failed:', error);
      res.status(500).json({ error: { code: 'PPDB_EXPORT_ERROR', message: 'Gagal mengekspor data PPDB.' } });
    }
  });

  return router;
}
