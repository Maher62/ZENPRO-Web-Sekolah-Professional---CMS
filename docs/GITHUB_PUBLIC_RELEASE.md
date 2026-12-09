# GitHub Public Release Checklist

**Product:** ZENPRO WEBSITE SEKOLAH PROFESSIONAL  
**Developer:** ZENPRO for Education  
**Creator:** Maher Zen  
**Copyright:** © 2026 Maher Zen. All Rights Reserved.

---

## 1. Safe Files to Publish to GitHub Public

The following directories and files are clean, required to build/run/deploy the application, and safe for public publication:

- `src/` — Frontend React application, backend Express API, shared schemas, security utilities, and unit/integration test suites.
- `prisma/schema.prisma` and `prisma/migrations/` — Complete additive PostgreSQL schema and migration history (**must remain tracked**).
- `deploy/` — Reference production templates (`Dockerfile`, `docker-compose.example.yml`, `Caddyfile`, `cloudflared-config.example.yml`, `zenpro-school.service`, `scripts/`).
- `docs/` — Architecture, phase guides, security policy, privacy policy, production deployment guide, and Phase 10.3 audit report.
- `server.ts`, `index.html`, `package.json`, `bun.lock`, `tsconfig.json`, `vite.config.ts`, `metadata.json`, `Caddyfile.example`.
- `.env.example` — Placeholder-only environment template (contains **zero** real secrets).
- `.gitignore` — Hardened ignore rules preventing local data and secrets from being tracked.

---

## 2. Files That MUST Remain Excluded from GitHub

The hardened `.gitignore` automatically excludes the following local/runtime artifacts:

- `.env`, `.env.local`, `.env.production`, `.env.*` (except `.env.example`)
- `.aistudio/` and `.playwright-cli/` (local workspace/QA artifacts)
- `data/` (local embedded PGlite PostgreSQL database files)
- `storage/`, `uploads/` (uploaded media assets and private PPDB/complaint files)
- `backups/`, `exports/`, `*.dump`, `*.bak`, `*.sql.gz`, `*.tar.gz`, `*.db`, `*.sqlite*`
- `*.pem`, `*.key`, `*.crt`, `*.p12`, `cloudflared-config.yml` (certificates, private keys, and real tunnel configs)
- `node_modules/`, `dist/`, `build/`, `coverage/`, `*.log`

---

## 3. Pre-Push Verification Commands

Run these commands locally right before creating the initial commit or pushing to GitHub Public:

```bash
# 1. Confirm no ignored/sensitive files are staged
git status --ignored --short

# 2. Verify Prisma schema & all automated tests pass
DATABASE_URL="postgresql://localhost:5432/zenpro" npx prisma validate
npm test

# 3. Verify TypeScript typecheck & production bundle
npm run lint
npm run build

# 4. Run dependency audit
bun audit

# 5. Quick secret scan over tracked files
git grep -nE '(AIza[0-9A-Za-z_-]{35}|sk-[A-Za-z0-9]{20,}|ghp_[A-Za-z0-9]{20,}|BEGIN .*PRIVATE KEY)' || echo "Clean"
```

---

## 4. Handling Accidental Secret Exposure in Git

If a secret file (such as `.env` or a backup archive) was ever committed in an existing local clone:

1. **Untrack immediately:** `git rm --cached .env` and verify `.gitignore` blocks it.
2. **Rotate every exposed credential immediately** (see `docs/SECURITY.md` Section 4). Deleting a file in a new commit does **not** remove it from Git history.
3. **Purge Git history** using `git filter-repo --path .env --invert-paths` before pushing to a public remote.

---

## 5. Product Identity & Licensing

ZENPRO Website Sekolah Professional is developed by **ZENPRO for Education** (Creator: **Maher Zen**, © 2026 Maher Zen. All Rights Reserved.). Keep developer credit intact according to product licensing terms while allowing each adopting school to fully customize its own institutional identity via the School Setup Wizard and Admin CMS.
