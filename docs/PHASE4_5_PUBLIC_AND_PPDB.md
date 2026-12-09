# PHASE 4 & PHASE 5 — Public School Portal & Online Admissions (PPDB / SPMB)

**Product:** ZENPRO WEBSITE SEKOLAH PROFESSIONAL (`ZENPRO for Education`)  
**Default School Seed:** `SMK AL IHSAN KRIAN` (`NPSN: 69990338`, Sidoarjo, Jawa Timur, Indonesia)  
**Copyright:** © 2026 Maher Zen. All Rights Reserved.

---

## Phase 4: Public School Portal & Communication Channels

### Public Bilingual Routes (`/id/...` & `/en/...`)
- **Beranda (`/:locale/`):** Unified `PublicShell` header/footer, live school identity from PostgreSQL, active study programs, latest published news, custom Visual Builder homepage sections, and direct links to school services.
- **Profil Sekolah (`/:locale/profil`):** Official identity table, CMS-managed profile sections (Sejarah, Visi & Misi, Sambutan Kepala Sekolah), school facilities, and student/school achievements.
- **Akademik (`/:locale/akademik`):** Active vocational study programs (`study_programs`) and published Guru & Tenaga Kependidikan (`staff_members`).
- **Berita & Pengumuman (`/:locale/berita` & `/:locale/berita/:slug`):** Published articles/announcements only (`PUBLISHED`) with Indonesian fallback banner if English translation is still in draft.
- **Pencarian Global (`/:locale/pencarian`):** Queries `GET /api/v1/public/search?q=...&locale=...` across published posts, published pages, active study programs, visible facilities, and published staff — strictly excluding drafts, archived records, and private tables.
- **Kontak & Peta Lokasi (`/:locale/kontak`):** Official school contact details, active WhatsApp Click-to-Chat channels, visible social media links, and embedded OpenStreetMap iframe when coordinates are configured.
- **Dynamic SEO Metadata:** `syncBilingualSeoHead()` dynamically updates `<title>`, `<meta name="description">`, `rel="canonical"`, and `hreflang` (`id`, `en`, `x-default`) per route.

### Admin Channel Management (`/admin/identity` → Tab "WhatsApp, Media Sosial & Peta")
- Backed by `GET/PUT /api/v1/admin/channels/*` with RBAC (`settings.read`, `settings.update`), CSRF protection, and audit logging.
- WhatsApp Click-to-Chat floating widget only renders publicly when at least one channel has a valid E.164 phone number and `is_active = TRUE`.

---

## Phase 5: PPDB / SPMB Online Admissions

### Public Admissions Portal (`/:locale/ppdb`)
1. **Informasi & Jalur:** Displays active admission period, tracks with quotas, active study programs, and published announcements — or an honest closed state when no active period/track/program is configured.
2. **Persyaratan Berkas:** Dynamic requirement table showing code, label, required/optional status, allowed formats, and size limit.
3. **Formulir Pendaftaran Online & Unggah Berkas Privat:**
   - `POST /api/v1/public/ppdb/register` (rate-limited): validates all fields with Zod, encrypts 16-digit NIK using **AES-256-GCM** (`applicants.nik_encrypted`), computes **HMAC-SHA256** (`applicants.nik_hash`) to block duplicate registrations in the same period (`409`), generates unique `SPMB-YYYY-XXXXXX` registration number + 8-character `accessCode` (stored only as SHA-256 hash).
   - `POST /api/v1/public/ppdb/documents` (rate-limited): authenticates with `registrationNumber + accessCode`, validates binary magic bytes (PDF/JPG/PNG/WEBP, max 5 MB), and stores files strictly as `visibility = 'PRIVATE'` outside public media endpoints.
4. **Cek Status Pendaftaran:**
   - `POST /api/v1/public/ppdb/status` (rate-limited): requires exact `registrationNumber + accessCode` (constant-time hash check), returns masked applicant name (`R*** P*****`), current selection status, document verification statuses, and status history timeline — never exposing raw NIK, phone, address, or guardian PII.

### Admin PPDB Management CMS (`/admin/ppdb`)
- Protected by RBAC (`ppdb.read`, `ppdb.verify`, `ppdb.manage`) and CSRF protection.
- **Pendaftar & Verifikasi:** Live KPI counters, period/status/search filters, applicant detail modal with masked NIK, authenticated private document download (`Cache-Control: private, no-store`), document Approve/Reject controls, selection status updates with official notes, and **CSV Export** (`GET /api/v1/admin/ppdb/export.csv`) featuring RFC 4180 escaping, spreadsheet formula-injection neutralization, and masked NIK values.
- **Periode, Jalur & Berkas:** Create/activate admission periods, manage tracks & quotas, and configure document requirement checklists.
- **Pengumuman PPDB:** Publish bilingual admissions announcements directly to the public portal.
