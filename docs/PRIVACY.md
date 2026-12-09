# Privacy & Personal Data Policy

**Product:** ZENPRO WEBSITE SEKOLAH PROFESSIONAL  
**Developer:** ZENPRO for Education  
**Creator:** Maher Zen  
**Copyright:** © 2026 Maher Zen. All Rights Reserved.

---

## 1. Public Institutional Identity vs. Personal Data

ZENPRO Website Sekolah Professional separates **public institutional information** from **personal data**:

- **Public Institutional Identity (Safe for Public Display):** School name (for example initial seed `SMK AL IHSAN KRIAN`), NPSN (`69990338`), school level/status, official school address, public announcements, academic programs, facilities, and official school contact channels explicitly published by the school administrator.
- **No Locked Demo Identity:** Although initial seed data provides a ready-to-inspect school installation (`SMK AL IHSAN KRIAN`, NPSN `69990338`), every school deploying ZENPRO can replace 100% of its identity, branding, logo, colors, address, and contact channels through the **School Setup Wizard** or **Admin → Identitas Sekolah**.
- **Official WhatsApp Contact:** No personal or hardcoded WhatsApp phone number is embedded in the source code. Schools optionally configure official WhatsApp contact numbers via the Admin CMS, validated in strict international E.164 format before generating `https://wa.me/...` links.

---

## 2. Personal Data Minimization by Module

| Module | Data Collected | Public Exposure Rules |
|---|---|---|
| **Administrator & Staff Accounts** | Full name, work email, bcrypt password hash, role assignments | Never exposed publicly; password hashes are never returned in API responses or logs. |
| **GTK (Teachers & Education Staff)** | Public display name, role/category, subject/department, bio, inspiring quote, circular profile photo; optional internal NIP/NUPTK | **NIP and NUPTK are internal-only** and are strictly stripped from all public API responses and public pages. |
| **Chapters & Memories Alumni** | Alumni name, batch year, optional graduation year, message category, message text, optional profile photo | **No sensitive PII** (no NIK, NISN, phone number, email, or home address) is requested. All public submissions start as `PENDING_REVIEW` and remain hidden until approved by a school moderator. Uploaded photos have EXIF/GPS metadata stripped via `sharp`. |
| **PPDB / SPMB Online** | Applicant identity, NIK, parent/guardian details, supporting documents | Stored privately with AES-256-GCM encryption for sensitive fields, private storage driver confinement, RBAC-restricted admin viewing, and masked status lookup by registration number + access code. |
| **Private Complaints / Aspirations** | Subject, description, optional reporter name/contact, optional attachment | Strictly private; accessible only via ticket code + access secret or authorized `COMPLAINT_HANDLER` / `ADMIN` roles. |
| **Visitor Analytics** | Aggregated daily pageviews for public `/id/` and `/en/` paths | Privacy-friendly; does not store raw visitor IP addresses, tracking cookies, or cross-site identifiers. |

---

## 3. Repository & Demo Data Hygiene

Before pushing to a public GitHub repository:
- **Never commit** `.env`, `.env.local`, `.env.production`, local database folders (`data/`), runtime uploads (`storage/`, `uploads/`), backups (`backups/`, `*.sql.gz`, `*.dump`), or local AI Studio artifacts (`.aistudio/`, `.playwright-cli/`).
- **Seed Data Rule:** `src/server/db/seed.ts` seeds only structural lookup catalogs (roles, permissions, categories, navigation skeletons) and institutional metadata—zero real personal accounts, zero real phone numbers, zero real student/parent/alumni records, and zero default passwords.
- **Screenshots & Documentation:** Any visual screenshot added to documentation must use demonstration data only and must never expose real credentials, session tokens, private admin dashboards, or real personal information.

---

## 4. Audit Logging & Redaction

Security-relevant actions are recorded in `audit_logs`. The audit redactor (`src/server/security/auditRedactor.ts`) automatically strips sensitive keys (passwords, tokens, cookies, authorization headers, NIK, secrets) before persisting audit metadata.
