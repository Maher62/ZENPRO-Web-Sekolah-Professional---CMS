# ZENPRO Website Sekolah Professional — Phase 1 Architecture & ERD

**Product Identity:** ZENPRO for Education  
**Tagline:** Official School Website & Integrated Content Management System  
**Copyright:** © 2026 Maher Zen. All Rights Reserved.  
**Initial School Configuration:** SMK AL IHSAN KRIAN (NPSN: 69990338, Sidoarjo, Jawa Timur, Indonesia)

---

## 1. Runtime Audit & Architectural Adaptation

- **Target Deployment:** Ubuntu Server 24.04 LTS (Proxmox VM), Node.js 22+, PostgreSQL 16+, Caddy reverse proxy, Cloudflare Tunnel.
- **AI Studio Runtime Adaptation:** The container provides Node.js `v22.23.5`, Express 4, Vite 8, React 19, TypeScript, and Tailwind CSS v4 without a local PostgreSQL daemon.
- **Dual-Mode PostgreSQL Engine (Zero Cloud Lock-In):**
  - When `DATABASE_URL` is configured (Ubuntu Server / external PostgreSQL), the server uses `pg.Pool` directly against PostgreSQL.
  - When `DATABASE_URL` is unset (AI Studio / zero-setup local development), the server runs **PGlite** (`@electric-sql/pglite`, real PostgreSQL compiled to WebAssembly) persisted to `./data/zenpro-pg` and `memory://` for isolated integration test runs.
  - Both engines execute the exact same versioned PostgreSQL migrations under `prisma/migrations/` inside database transactions with SHA-256 checksum tracking (`_zenpro_migrations`).
  - `prisma/schema.prisma` defines the canonical schema across all 10 modular domains and is validated via `prisma validate`.

---

## 2. Modular Monolith Directory Structure

```text
/
├── server.ts                         # Express + Vite modular monolith entry point (port 3000)
├── prisma.config.ts                  # Prisma CLI configuration
├── prisma/
│   ├── schema.prisma                 # Canonical PostgreSQL ERD (56 tables, 10 domains)
│   └── migrations/
│       └── 20261208000000_phase1_foundation/
│           └── migration.sql         # Versioned PostgreSQL DDL
├── docs/
│   └── PHASE1_ARCHITECTURE_AND_ERD.md
└── src/
    ├── shared/                       # Shared contracts & bilingual types
    │   └── types.ts
    ├── server/                       # Backend modular monolith
    │   ├── app.ts                    # Express factory (testable in isolation)
    │   ├── config/env.ts             # Environment variable validation & defaults
    │   ├── db/
    │   │   ├── client.ts             # Dual-mode PostgreSQL adapter (pg Pool + PGlite)
    │   │   ├── migrator.ts           # Transactional SQL migration runner
    │   │   ├── seed.ts               # Safe idempotent development/initial seeder
    │   │   └── seed-cli.ts           # CLI entrypoint for npm run db:seed
    │   ├── security/
    │   │   ├── password.ts           # bcrypt hashing & password policy validation
    │   │   ├── token.ts              # Cryptographic opaque tokens, SHA-256 hashing, timing-safe eq
    │   │   ├── rbac.ts               # 6-role RBAC permission catalog & enforcement helpers
    │   │   ├── redact.ts             # Audit log secret redaction filter
    │   │   └── security.test.ts      # Unit tests (node:test)
    │   ├── middleware/
    │   │   ├── securityHeaders.ts    # Safe HTTP security headers (iframe-compatible)
    │   │   ├── rateLimit.ts          # Per-IP & login rate limiter
    │   │   └── auth.ts               # HTTP-only session auth, CSRF check, RBAC permission guard
    │   ├── services/
    │   │   ├── auditService.ts       # Structured audit logging with redaction
    │   │   └── authService.ts        # First-run bootstrap, login lockout, session lifecycle
    │   ├── routes/
    │   │   ├── health.ts             # GET /api/v1/health
    │   │   ├── public.ts             # GET /api/v1/public/identity
    │   │   ├── auth.ts               # Bootstrap, login, logout, me
    │   │   └── admin.ts              # Overview, users, roles, identity settings, audit logs, sessions
    │   └── phase1.integration.test.ts# End-to-end API, Auth, RBAC & DB integration tests
    └── client/                       # React 19 + TypeScript + Tailwind v4 SPA
        ├── lib/api.ts                # Typed API client with automatic CSRF header injection
        ├── context/AuthContext.tsx   # Session state & RBAC helpers
        ├── context/LocaleContext.tsx # Bilingual /id/ and /en/ routing + SEO hreflang sync
        ├── components/               # Modular UI components (public + admin)
        └── pages/                    # Public Portal, Admin Login/Bootstrap, Admin CMS views
```

---

## 3. Database ERD Summary (64 Tables across 9 Domain Groups)

1. **Identity & Security (8 tables):** `users`, `roles`, `permissions`, `user_roles`, `role_permissions`, `sessions`, `audit_logs`, `login_attempts`
2. **Website & Visual Builder (10 tables):** `school_settings`, `website_settings`, `media_assets`, `navigation_menus`, `navigation_items`, `navigation_item_translations`, `site_pages`, `site_page_translations`, `page_sections`, `page_revisions`
3. **Content Management (9 tables):** `post_categories`, `post_category_translations`, `post_tags`, `posts`, `post_translations`, `post_tag_links`, `post_media`, `post_revisions`, `post_approvals`
4. **School Profile & GTK (10 tables):** `school_profiles`, `school_profile_translations`, `school_facilities`, `school_facility_translations`, `school_achievements`, `school_achievement_translations`, `staff_positions`, `staff_profiles`, `study_programs`, `study_program_translations`
5. **PPDB / SPMB Admissions (10 tables):** `admission_periods`, `admission_tracks`, `admission_requirements`, `applicants`, `applicant_addresses`, `applicant_guardians`, `applications`, `application_documents`, `application_status_logs`, `admission_announcements`
6. **Events & Academic Calendar (5 tables):** `event_categories`, `events`, `event_translations`, `event_media`, `academic_calendars`
7. **Gallery & Download Center (5 tables):** `galleries`, `gallery_translations`, `gallery_items`, `download_categories`, `download_documents`
8. **Private Complaints (5 tables):** `complaint_categories`, `complaints`, `complaint_messages`, `complaint_attachments`, `complaint_status_logs`
9. **Integrations (2 tables):** `whatsapp_settings`, `social_media_links`

*(Total: 64 domain tables + `_zenpro_migrations` internal migration ledger)*

---

## 4. Security Architecture Implemented in Phase 1

- **Password Security:** `bcryptjs` with configurable cost (default 12), strong password policy (min 10 chars, upper, lower, digit, symbol), dummy timing-safe verification on unknown emails.
- **No Hardcoded Default Admin Credentials:** Initial `SUPER_ADMIN` is claimed once via atomic `POST /api/v1/auth/bootstrap` (disabled permanently as soon as 1 user exists or when `ALLOW_FIRST_RUN_SETUP=false`).
- **Session Security:** 256-bit cryptographically random session tokens; only SHA-256 hashes are stored in `sessions`. Cookies emitted with `HttpOnly`, `Path=/`, and `Secure; SameSite=None; Partitioned` over HTTPS (`SameSite=Lax` on HTTP localhost).
- **CSRF Protection:** Synchronizer CSRF token (`X-CSRF-Token`) verified via `crypto.timingSafeEqual` plus Origin/Host checks on cookie-authenticated mutations.
- **Brute-Force Protection:** Database-backed `login_attempts` tracking + progressive account lockout (`locked_until`) + IP sliding-window rate limiter.
- **Backend RBAC:** Every `/api/v1/admin/*` route enforces granular permissions (`dashboard.view`, `users.read`, `users.create`, `users.update`, `roles.read`, `roles.assign`, `settings.read`, `settings.update`, `audit.read`, `sessions.read`, `sessions.revoke`) server-side.
- **Audit Logging with Redaction:** All authentication, user/role management, and school identity mutations write to `audit_logs` after recursive secret-key redaction (passwords, hashes, cookies, CSRF tokens are never logged).
