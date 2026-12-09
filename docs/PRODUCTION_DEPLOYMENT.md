# Production Deployment Guide

**Product:** ZENPRO WEBSITE SEKOLAH PROFESSIONAL  
**Developer:** ZENPRO for Education  
**Creator:** Maher Zen  
**Copyright:** © 2026 Maher Zen. All Rights Reserved.

---

## 1. Recommended Topologies

### Option A — Single School Instance (Ubuntu Server / Proxmox VM + PostgreSQL + Caddy or Cloudflare Tunnel)
Ideal for a single school portal with predictable traffic and full self-hosted data sovereignty:
- **App:** Node.js 20+ running `npm run start` (`tsx server.ts`) bound to `127.0.0.1:3000` via systemd (`deploy/zenpro-school.service`) or Docker (`deploy/docker-compose.example.yml`).
- **Database:** Managed PostgreSQL 15/16 (`DATABASE_URL=postgresql://...`).
- **HTTPS Edge:** Caddy (`deploy/Caddyfile`) with automatic Let's Encrypt TLS **or** Cloudflare Tunnel (`deploy/cloudflared-config.example.yml`) for zero open inbound router ports.

### Option B — High-Availability / Multi-Instance Deployment
If running multiple app containers behind a load balancer:
- Share a single PostgreSQL primary database.
- Switch storage to S3-compatible object storage (`STORAGE_DRIVER="s3"`, e.g. MinIO/R2/S3).
- Enforce edge rate limiting (Cloudflare WAF or reverse-proxy rate limits) in addition to the in-memory app limiter, or back the limiter with Redis.

---

## 2. Production Environment Setup

Create `/etc/zenpro-school/env` (mode `600`, owned by `zenpro:zenpro`):

```bash
NODE_ENV="production"
PORT="3000"
APP_URL="https://website-sekolah-anda.sch.id"

# Trust only local loopback reverse proxy (Caddy or cloudflared on 127.0.0.1)
TRUST_PROXY="loopback"

# External PostgreSQL connection string (required in production)
DATABASE_URL="postgresql://zenpro_app:STRONG_DB_PASSWORD@127.0.0.1:5432/zenpro_school"

# Generate via: openssl rand -hex 32
SESSION_SECRET="REPLACE_WITH_64_CHAR_RANDOM_HEX"
SESSION_TTL_HOURS="12"
BCRYPT_COST="12"

# Keep "false" in steady-state production!
# Set to "true" ONLY during the initial empty-database setup, then immediately set back to "false".
ALLOW_FIRST_RUN_SETUP="false"

STORAGE_DRIVER="local"
STORAGE_LOCAL_ROOT="/opt/zenpro-school/storage"
```

> **Fail-Closed Guarantee:** If `SESSION_SECRET` is missing/weak, `DATABASE_URL` is missing/invalid, `BCRYPT_COST < 10`, `TRUST_PROXY="true"`, or `SEED_DEV_ADMIN_*` is set while `NODE_ENV=production`, the server aborts startup immediately with a clear diagnostic error.

---

## 3. Database Installation & Migration Procedure

1. Create a dedicated least-privilege PostgreSQL user and database:
   ```sql
   CREATE USER zenpro_app WITH PASSWORD 'STRONG_DB_PASSWORD';
   CREATE DATABASE zenpro_school OWNER zenpro_app;
   ```
2. Build the frontend bundle:
   ```bash
   npm ci
   npm run build
   ```
3. Start the server. On startup, `runMigrations(db)` automatically executes all pending additive migrations from `prisma/migrations/` in chronological order and records them in `_zenpro_migrations`, followed by idempotent structural seeding (`seedDatabase`). Never run `prisma migrate reset` on production.

---

## 4. First-Run Super Admin & School Setup Wizard

1. On a **brand-new empty database**, temporarily set `ALLOW_FIRST_RUN_SETUP="true"` in `/etc/zenpro-school/env` and start the service.
2. Open `https://website-sekolah-anda.sch.id/admin/login`.
3. Complete the **First-Run Super Admin & School Setup Wizard** using a strong password (minimum 10 characters with uppercase, lowercase, digits, and symbol) and enter the adopting school's official name, NPSN, level, status, and contact details.
4. Immediately set `ALLOW_FIRST_RUN_SETUP="false"` in `/etc/zenpro-school/env` and restart the service (`sudo systemctl restart zenpro-school`).
5. Even before restarting, once the first user row exists in `users`, the bootstrap endpoint permanently returns `409 ALREADY_INITIALIZED` and is protected against concurrent race conditions by `pg_advisory_xact_lock`.

---

## 5. HTTPS, Reverse Proxy & Security Headers

- **Caddy (`deploy/Caddyfile`):** Terminates HTTPS automatically, sends `X-Forwarded-Proto: https` to `127.0.0.1:3000`, and sets HSTS. With `TRUST_PROXY="loopback"`, Express honors `X-Forwarded-For` and `X-Forwarded-Proto` strictly from `127.0.0.1`/`::1` and emits `Strict-Transport-Security`, `X-Frame-Options: SAMEORIGIN`, and `frame-ancestors 'self'`.
- **Cloudflare Tunnel (`deploy/cloudflared-config.example.yml`):** Run `cloudflared` on the same VM forwarding to `http://127.0.0.1:3000` with `TRUST_PROXY="loopback"`. Enable Cloudflare HTTPS redirection ("Always Use HTTPS") and Bot/Rate-Limit rules at the edge.
- **No direct internet exposure of port 3000:** Keep port `3000` bound to localhost or blocked by UFW (`ufw deny 3000/tcp`) so external callers cannot bypass the reverse proxy.

---

## 6. Backup & Restore

- **Automated PostgreSQL backups:** Schedule `deploy/scripts/backup-postgres.sh` via cron/systemd timer and copy encrypted dumps off-server daily. Also back up `/opt/zenpro-school/storage` (uploaded media & private documents).
- **Restore verification:** Test restores periodically on a staging VM using `deploy/scripts/restore-postgres.sh` or the Admin CMS Backup/Restore module (`Admin → Sistem & Backup`), which runs inside a single database transaction.
- **Smoke verification:** Run `deploy/scripts/verify-production.sh https://website-sekolah-anda.sch.id` after each deployment.
