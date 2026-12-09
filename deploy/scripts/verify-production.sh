#!/usr/bin/env bash
# ZENPRO Website Sekolah Professional — Post-Deployment Production Verification Script
# Usage: ./deploy/scripts/verify-production.sh https://smkalihsankrian.sch.id

set -euo pipefail

BASE_URL="${1:-http://127.0.0.1:3000}"
BASE_URL="${BASE_URL%/}"

echo "[ZENPRO VERIFY] Running production smoke checks against ${BASE_URL}..."

check_endpoint() {
  local path="$1"
  local expected_code="$2"
  local expected_substr="$3"
  local body
  local code

  code="$(curl -sS -o /tmp/zenpro_verify_body.$$ -w '%{http_code}' "${BASE_URL}${path}")"
  body="$(cat /tmp/zenpro_verify_body.$$)"
  rm -f /tmp/zenpro_verify_body.$$

  if [[ "${code}" != "${expected_code}" ]]; then
    echo "[FAIL] ${path} returned HTTP ${code} (expected ${expected_code})" >&2
    exit 1
  fi
  if [[ -n "${expected_substr}" && "${body}" != *"${expected_substr}"* ]]; then
    echo "[FAIL] ${path} response missing expected content: ${expected_substr}" >&2
    exit 1
  fi
  echo "[PASS] ${path} -> HTTP ${code}"
}

check_endpoint "/api/v1/health" "200" '"status":"ok"'
check_endpoint "/api/v1/public/identity" "200" '"npsn"'
check_endpoint "/robots.txt" "200" "Sitemap:"
check_endpoint "/sitemap.xml" "200" "<urlset"
check_endpoint "/id/" "200" ""
check_endpoint "/en/" "200" ""

# Confirm unauthenticated access to admin APIs is strictly blocked
ADMIN_STATUS="$(curl -sS -o /dev/null -w '%{http_code}' "${BASE_URL}/api/v1/admin/overview")"
if [[ "${ADMIN_STATUS}" != "401" ]]; then
  echo "[FAIL] /api/v1/admin/overview returned HTTP ${ADMIN_STATUS} for unauthenticated request (expected 401)" >&2
  exit 1
fi
echo "[PASS] /api/v1/admin/overview rejects unauthenticated requests (HTTP 401)"

# Confirm security headers are emitted
HEADERS="$(curl -sSI "${BASE_URL}/api/v1/health" | tr -d '\r')"
for hdr in "x-content-type-options: nosniff" "referrer-policy:"; do
  if ! echo "${HEADERS}" | grep -iq "${hdr}"; then
    echo "[FAIL] Missing required security header: ${hdr}" >&2
    exit 1
  fi
done
echo "[PASS] HTTP security headers verified"

echo "[ZENPRO VERIFY] All production verification checks passed!"
