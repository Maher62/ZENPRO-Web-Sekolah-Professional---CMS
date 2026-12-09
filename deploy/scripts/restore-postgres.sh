#!/usr/bin/env bash
# ZENPRO Website Sekolah Professional — Verified PostgreSQL & Media Restore Script
# Usage: DATABASE_URL="postgresql://..." ./restore-postgres.sh /var/backups/zenpro-school/20261208T010000Z --confirm

set -euo pipefail

BACKUP_DIR="${1:-}"
CONFIRM_FLAG="${2:-}"
STORAGE_PARENT="${STORAGE_PARENT:-/opt/zenpro-school}"

if [[ -z "${BACKUP_DIR}" || ! -d "${BACKUP_DIR}" ]]; then
  echo "Usage: DATABASE_URL='postgresql://...' $0 <backup_directory> --confirm" >&2
  exit 1
fi

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "[ERROR] DATABASE_URL environment variable is required." >&2
  exit 1
fi

echo "[ZENPRO RESTORE] Verifying SHA-256 checksums before restore..."
(
  cd "${BACKUP_DIR}"
  sha256sum -c SHA256SUMS.txt
)

if [[ "${CONFIRM_FLAG}" != "--confirm" ]]; then
  echo "[ZENPRO RESTORE] Verification PASSED. Dry-run complete."
  echo "Re-run with --confirm to restore PostgreSQL database and storage files."
  exit 0
fi

echo "[ZENPRO RESTORE] Restoring PostgreSQL database (single transaction)..."
pg_restore --clean --if-exists --no-owner --no-acl --single-transaction --dbname="${DATABASE_URL}" "${BACKUP_DIR}/database.dump"

if [[ -f "${BACKUP_DIR}/storage.tar.gz" ]]; then
  echo "[ZENPRO RESTORE] Restoring storage files into ${STORAGE_PARENT}..."
  mkdir -p "${STORAGE_PARENT}"
  tar -xzf "${BACKUP_DIR}/storage.tar.gz" -C "${STORAGE_PARENT}"
fi

echo "[ZENPRO RESTORE] Restore completed cleanly."
