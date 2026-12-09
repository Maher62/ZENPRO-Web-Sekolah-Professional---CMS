# ZENPRO WEBSITE SEKOLAH PROFESSIONAL — Phase 6 & Phase 7 Architecture & Security Summary

**Product Identity:** ZENPRO for Education  
**Tagline:** Official School Website & Integrated Content Management System  
**Copyright:** © 2026 Maher Zen. All Rights Reserved.  
**Initial School Seed:** SMK AL IHSAN KRIAN (NPSN 69990338, Sidoarjo, Jawa Timur, Indonesia)

---

## Phase 6 — School Services & Information Modules

1. **Agenda & Kalender Akademik**
   - Public route: `/:locale/agenda` (`GET /api/v1/public/events`)
   - Admin route: `/admin/events` (`/api/v1/admin/events`, permission: `events.manage`)
   - Strictly serves only `PUBLISHED` events and published academic calendar milestones.

2. **Galeri Foto & Video**
   - Public route: `/:locale/galeri` (`GET /api/v1/public/galleries`)
   - Admin route: `/admin/gallery` (`/api/v1/admin/gallery`, permission: `gallery.manage`)
   - Photo albums only accept `PUBLIC` image assets from Media Library.
   - Video albums validate YouTube URLs strictly via `extractYouTubeVideoId()` and render via `https://www.youtube-nocookie.com/embed/{id}`.

3. **Pusat Download Dokumen Resmi**
   - Public route: `/:locale/unduhan` (`GET /api/v1/public/downloads`, `GET /api/v1/public/downloads/:id/file`)
   - Admin route: `/admin/downloads` (`/api/v1/admin/downloads`, permission: `downloads.manage`)
   - Public downloads strictly enforce `is_approved = TRUE AND is_active = TRUE AND visibility = 'PUBLIC'` with `Content-Disposition: attachment` and `X-Content-Type-Options: nosniff`.

4. **Pengaduan & Aspirasi Privat**
   - Public route: `/:locale/pengaduan` (`/api/v1/public/complaints/*`)
   - Admin route: `/admin/complaints` (`/api/v1/admin/complaints/*`)
   - Randomized ticket codes (`ADU-YYYY-XXXXXX`) + 8-char SHA-256-hashed access secret verified via constant-time comparison.
   - Supporting evidence is strictly stored as `PRIVATE` media and validated by magic bytes (never accessible via `/api/v1/media/:id`).
   - Strict RBAC/IDOR enforcement: `COMPLAINT_HANDLER` users can only read, download attachments from, reply to, and update tickets explicitly assigned to them. Plaintext access secrets are never written to `audit_logs`.

---

## Phase 7 — Dynamic SEO, Security Hardening & Verified Backups

1. **Dynamic SEO & Schema.org JSON-LD**
   - `GET /robots.txt`: Allows `/id/` and `/en/`, disallows `/admin/` and `/api/`, references `/sitemap.xml`.
   - `GET /sitemap.xml`: Generated live from PostgreSQL with bilingual `hreflang` alternates (`id`, `en`, `x-default`), strictly excluding `DRAFT`/`ARCHIVED` items.
   - `syncBilingualSeoHead()`: Dynamically synchronizes canonical URLs, `hreflang`, OpenGraph, Twitter Cards, and `EducationalOrganization` JSON-LD using live school settings.

2. **System Security Readiness & Logical Backup Verification**
   - Admin workspace: `/admin/backup` (`GET /api/v1/admin/system/readiness`, `POST /api/v1/admin/system/backups/export`, `POST /api/v1/admin/system/backups/verify`).
   - Logical JSON backups exclude sensitive credential/PII tables (`users.password_hash`, `sessions`, `ppdb_applicants.nik_encrypted`, `complaints.access_secret_hash`) and sign payloads with a deterministic SHA-256 integrity checksum.
   - Production reverse proxy and container templates provided in `/Caddyfile.example` and `/deploy/docker-compose.example.yml`.
