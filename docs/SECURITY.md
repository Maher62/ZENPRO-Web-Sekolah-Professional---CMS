# Security Policy & Hardening Guide

**Product:** ZENPRO WEBSITE SEKOLAH PROFESSIONAL  
**Developer:** ZENPRO for Education  
**Creator:** Maher Zen  
**Copyright:** © 2026 Maher Zen. All Rights Reserved.

---

## 1. Security Architecture Overview

ZENPRO Website Sekolah Professional is engineered with defense-in-depth across configuration, authentication, authorization, input handling, file storage, and HTTP security headers:

- **Fail-Closed Production Startup (`src/server/config/env.ts`):** When `NODE_ENV=production`, the server refuses to start unless `SESSION_SECRET` (at least 32 high-entropy characters, never a default/placeholder), `DATABASE_URL` (`postgres://` or `postgresql://`), `BCRYPT_COST >= 10`, and a strict `TRUST_PROXY` value are configured. Development seed credentials (`SEED_DEV_ADMIN_*`) are blocked in production.
- **First-Run Administrator Protection (`src/server/services/authService.ts`):** `ALLOW_FIRST_RUN_SETUP` defaults to `false` in production. Even when temporarily enabled for initial installation on an empty database, `POST /api/v1/auth/bootstrap` is serialized with both an in-process lock and a PostgreSQL transaction-scoped advisory lock (`pg_advisory_xact_lock`) and counts all records in `users` so concurrent requests cannot create duplicate first-run `SUPER_ADMIN` accounts and deleting an account never re-opens bootstrap.
- **Password & Session Security:** Passwords use `bcryptjs` (cost 12 in production) with length/complexity validation and are never logged. Sessions use opaque random tokens stored only as SHA-256 hashes in PostgreSQL with `HttpOnly`, `SameSite`, and `Secure` cookies over HTTPS, server-side revocation, and CSRF token verification (`X-CSRF-Token`) on state-changing routes.
- **Granular RBAC:** All administrative endpoints enforce server-side role and permission checks across 6 least-privilege roles (`SUPER_ADMIN`, `ADMIN`, `EDITOR`, `CONTRIBUTOR`, `PPDB_OPERATOR`, `COMPLAINT_HANDLER`).
- **Sensitive Data Encryption:** PPDB NIK/applicant fields are encrypted at rest with AES-256-GCM and lookup hashes use HMAC-SHA256 derived from `SESSION_SECRET`.
- **Upload & Storage Security:** Uploaded files are validated by real file signatures (magic bytes) and image decoding (`sharp`), stored with UUID-based confined keys (`resolveConfinedStoragePath`), and protected against accidental deletion when referenced by school identity, hero slides, Principal Welcome, GTK, or Alumni records.
- **Multimedia & Social Embed Safety:** Only official provider URLs (`youtube-nocookie.com`, `youtube.com`, `instagram.com`, `facebook.com`, `tiktok.com`, `platform.twitter.com`, `openstreetmap.org`) are permitted in the Content Security Policy `frame-src` directive. User-supplied HTML iframes are never accepted.
- **Public Anti-Spam & Moderation:** Public forms (Alumni Memories, Complaints, PPDB) enforce rate limiting, input sanitization, strict status gating (`PENDING_REVIEW`), and anti-bot verification where applicable.

---

## 2. Generating Strong Secrets

Never copy placeholder values from `.env.example` into production. Generate a unique 64-character random hexadecimal secret per school installation:

```bash
openssl rand -hex 32
```

Store the generated value in `/etc/zenpro-school/env` (readable only by the service user: `chmod 600 /etc/zenpro-school/env`) or your container secret manager as `SESSION_SECRET`.

---

## 3. Reverse Proxy Trust & Rate Limiting

### Express `trust proxy` (`TRUST_PROXY`)
Client IP addresses used for login lockout, rate limiting, and audit logging are derived solely from `req.ip` as resolved by Express according to `TRUST_PROXY` (never by trusting raw unverified `X-Forwarded-For` headers):

- **Local Caddy or Cloudflare Tunnel (`127.0.0.1` / `::1`):** `TRUST_PROXY="loopback"` (default).
- **Direct server without proxy:** `TRUST_PROXY="false"`.
- **Single upstream proxy on a separate VM/subnet:** `TRUST_PROXY="1"` or the proxy's exact CIDR/IP (for example `10.0.0.5`).
- **Never set `TRUST_PROXY="true"` in production** (rejected automatically by startup validation).

### Rate Limiting Scope
The built-in rate limiter protects login, bootstrap, PPDB submission/tracking, complaint submission/tracking, and public alumni submission. Because it stores buckets in Node.js process memory:
- **Single-instance deployment (standard school VPS / Proxmox VM):** Effective out of the box, combined with PostgreSQL-backed `login_attempts` IP and per-account lockouts.
- **Multi-instance deployment:** Place rate limiting at the edge (Cloudflare WAF / Caddy rate-limit module) or back the middleware with a shared Redis store so counters are shared across instances.

---

## 4. Credential & Secret Rotation Procedure

If any secret (`SESSION_SECRET`, PostgreSQL password, Cloudflare Tunnel token, or S3 key) is ever exposed or suspected of compromise:

1. **Rotate immediately:**
   - Generate a new `SESSION_SECRET` with `openssl rand -hex 32`.
   - Change the PostgreSQL role password (`ALTER USER zenpro_app WITH PASSWORD '...';`) and update `DATABASE_URL`.
   - Rotate any Cloudflare Tunnel credentials or S3 credentials in their respective dashboards.
2. **Restart the application service:** Rotating `SESSION_SECRET` invalidates signed anti-bot tokens; revoke all active sessions in the `sessions` table (`UPDATE sessions SET revoked_at = NOW() WHERE revoked_at IS NULL;`) so all administrators must sign in again.
3. **Note on PPDB encrypted fields:** Because PPDB AES-256-GCM encryption derives its key from `SESSION_SECRET`, export/re-encrypt stored PPDB records before rotating `SESSION_SECRET` if active encrypted PPDB submissions exist, or archive completed admission periods first.
4. **If committed to Git:** Removing a secret in a newer commit does **not** erase it from Git history. Rotate the leaked credential first, then scrub history with `git filter-repo` before force-pushing.
5. **Audit review:** Inspect `audit_logs` and `login_attempts` for unauthorized activity.

---

## 5. Dependency Security Notes

Run `bun audit` (or `npm audit` if using npm lockfiles) before each release. As of Phase 10.3:
- Core runtime dependencies (`express`, `pg`, `bcryptjs`, `sharp`, `zod`, `multer`, `react`, `react-router-dom`) have **0 known vulnerabilities**.
- Two transitive advisories exist only in Prisma 6's build-time CLI config loader (`prisma@6.19.3 > @prisma/config > deepmerge-ts@7.1.5` and `effect@3.21.0`). Neither package is imported or executed at application runtime by the Express server or React frontend. Monitor Prisma's official release notes when upgrading across major versions.

---

## 6. Reporting a Security Issue

Please report suspected security issues privately to the maintainer (**ZENPRO for Education — Maher Zen**) with reproduction steps and affected versions rather than opening a public GitHub issue containing exploit details.
