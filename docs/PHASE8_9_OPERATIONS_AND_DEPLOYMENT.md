# ZENPRO Website Sekolah Professional — Operations, Security & Production Deployment Guide (Phase 8 & 9)

**Product Identity:** ZENPRO for Education  
**Tagline:** Official School Website & Integrated Content Management System  
**Copyright:** © 2026 Maher Zen. All Rights Reserved.  
**Initial School Profile:** SMK AL IHSAN KRIAN (NPSN 69990338, Sidoarjo, Jawa Timur, Indonesia)

---

## 1. Architecture Overview (Self-Hosted Modular Monolith)

The application is engineered to run completely on-premise on a school's **Ubuntu Server 24.04 LTS VM on Proxmox** without mandatory paid cloud dependencies:

- **Application Server:** Node.js 22 + Express + React/TypeScript SPA served from a single modular monolith on port `3000`.
- **Primary Database:** PostgreSQL 16 (65 normalized relational tables managed via Prisma schema + deterministic SQL migrations in `prisma/migrations/`). In sandbox environments without an external PostgreSQL daemon, an embedded PostgreSQL-compatible PGlite instance is used automatically.
- **Media Storage Abstraction:** `src/server/storage/storageDriver.ts` cleanly separates `LocalStorageDriver` (isolated `storage/public` & `storage/private` folders with magic-byte validation and path traversal confinement) from `S3CompatibleStorageDriver` (`STORAGE_DRIVER=s3` for MinIO / Cloudflare R2 / AWS S3).
- **Reverse Proxy & Public Ingress:** Caddy (`deploy/Caddyfile`) with automatic Let's Encrypt TLS, or Cloudflare Tunnel (`deploy/cloudflared-config.example.yml`) for zero-inbound-port school networks.

---

## 2. Production Environment Variables

Store secrets in `/etc/zenpro-school/env` (`chmod 600`, owned by `root:zenpro`). Never commit secrets into source control.

```env
NODE_ENV=production
PORT=3000
APP_URL="https://smkalihsankrian.sch.id"
DATABASE_URL="postgresql://zenpro_app:STRONG_PASSWORD@127.0.0.1:5432/zenpro_school?schema=public"
SESSION_SECRET="GENERATE_WITH_openssl_rand_hex_48"
STORAGE_DRIVER="local"
STORAGE_LOCAL_ROOT="/opt/zenpro-school/storage"
# Optional S3-compatible object storage:
# STORAGE_DRIVER="s3"
# S3_ENDPOINT="https://minio.school.local"
# S3_BUCKET="zenpro-school-media"
# S3_REGION="auto"
```

---

## 3. Deploying on Ubuntu Server (Proxmox VM)

### Option A: Native systemd + PostgreSQL 16 + Caddy
1. Provision Ubuntu 24.04 LTS VM (recommended: 2 vCPU, 4 GB RAM, 40 GB SSD).
2. Install PostgreSQL 16, Node.js 22 LTS, and Caddy.
3. Create database & dedicated role:
   ```sql
   CREATE USER zenpro_app WITH PASSWORD 'STRONG_PASSWORD';
   CREATE DATABASE zenpro_school OWNER zenpro_app;
   ```
4. Deploy code into `/opt/zenpro-school`, run `npm ci && npm run build`.
5. Install `deploy/zenpro-school.service` to `/etc/systemd/system/zenpro-school.service`, enable and start:
   ```bash
   sudo systemctl daemon-reload
   sudo systemctl enable --now zenpro-school
   ```
6. Copy `deploy/Caddyfile` to `/etc/caddy/Caddyfile` and reload Caddy, **or** configure `cloudflared` using `deploy/cloudflared-config.example.yml`.
7. Visit `https://<school-domain>/admin/setup` once to initialize the first Super Admin account (no hardcoded default password).

### Option B: Docker Compose
Use `deploy/Dockerfile` and `deploy/docker-compose.example.yml` to run the app, PostgreSQL 16, and Caddy in isolated containers.

---

## 4. Operational Controls in CMS (`/admin/backup`)

1. **Maintenance Mode:** Toggle maintenance mode cleanly from the Operations Console (`PATCH /api/v1/admin/system/maintenance`). Public visitors receive a dignified school maintenance page while signed-in CMS administrators see a live preview banner and continue editing uninterrupted.
2. **Zero-PII Visitor Analytics:** Public page views are aggregated daily in PostgreSQL (`daily_page_views`) with zero IP addresses, zero cookies, and zero personal data, displayed live on the Admin Dashboard and Diagnostics Console.
3. **Logical Backup & Safe Transactional Restore:** Export SHA-256 signed JSON configuration snapshots, run a non-destructive `DRY_RUN` simulation, and apply atomic configuration restores while strictly preserving user accounts, active sessions, encrypted PPDB applications, and private complaint tickets.
4. **Full Database & Media Backups:** Schedule `deploy/scripts/backup-postgres.sh` daily via cron/systemd timer and verify quarterly using `deploy/scripts/restore-postgres.sh` (dry-run mode first).
