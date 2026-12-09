#!/usr/bin/env bash
# ZENPRO Website Sekolah Professional — Automated PostgreSQL & Media Backup Script
# Usage: DATABASE_URL="postgresql://..." STORAGE_DIR="/opt/zenpro-school/storage" ./backup-postgres.sh

set -euo pipefail

BACKUP_ROOT="${BACKUP_ROOT:-/var/backups/zenpro-school}"
STORAGE_DIR="${STORAGE_DIR:-/opt/zenpro-school/storage}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
TARGET_DIR="${BACKUP_ROOT}/${TIMESTAMP}"

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "[ERROR] DATABASE_URL environment variable is required." >&2
  exit 1
fi

mkdir -p "${TARGET_DIR}"
chmod 700 "${TARGET_DIR}"

echo "[ZENPRO BACKUP] Exporting PostgreSQL database..."
pg_dump --format=custom --compress=9 --no-owner --no-acl "${DATABASE_URL}" > "${TARGET_DIR}/database.dump"

if [[ -d "${STORAGE_DIR}" ]]; then
  echo "[ZENPRO BACKUP] Archiving storage directory (${STORAGE_DIR})..."
  tar -czf "${TARGET_DIR}/storage.tar.gz" -C "$(dirname "${STORAGE_DIR}")" "$(basename "${STORAGE_DIR}")"
fi

echo "[ZENPRO BACKUP] Generating SHA-256 integrity manifest..."
(
  cd "${TARGET_DIR}"
  sha256sum * > SHA256SUMS.txt
)

echo "[ZENPRO BACKUP] Pruning backups older than ${RETENTION_DAYS} days..."
find "${BACKUP_ROOT}" -mindepth 1 -maxdepth 1 -type d -mtime "+${RETENTION_DAYS}" -exec rm -rf {} +

echo "[ZENPRO BACKUP] Completed successfully at ${TARGET_DIR}"
