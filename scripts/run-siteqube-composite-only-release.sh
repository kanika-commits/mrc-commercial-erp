#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
MIGRATION="$ROOT_DIR/docs/production-migration-package/202612190001_po_snapshot_org_composite_fks.sql"
ROLLBACK="$ROOT_DIR/docs/production-migration-package/rollback-202612190001_po_snapshot_org_composite_fks.sql"
EXPECTED_PROJECT="rlaxitbdtenbnlcpeazv"
EXPECTED_RECOVERY="dpl_HLQtZLpSZYrZwSG3tVk57pGxkqc7"
EXPECTED_MIGRATION_SHA="aa883d7b724349f43a241c483f940e0c0424c9877ce7220db3c6e322f9a79a7f"
EXPECTED_APP_COMMIT="91eb0f4c775a9b7e10d32facaff7854f7eb6b64a"

fail(){ echo "FAIL: $*" >&2; exit 2; }
[[ "${SITEQUBE_PROJECT_REF:-}" == "$EXPECTED_PROJECT" ]] || fail "set SITEQUBE_PROJECT_REF=$EXPECTED_PROJECT"
[[ "${SITEQUBE_RECOVERY_DEPLOYMENT:-}" == "$EXPECTED_RECOVERY" ]] || fail "set SITEQUBE_RECOVERY_DEPLOYMENT=$EXPECTED_RECOVERY"
[[ -s "$MIGRATION" && -s "$ROLLBACK" ]] || fail "missing composite migration or rollback artifact"
[[ "$(shasum -a 256 "$MIGRATION" | awk '{print $1}')" == "$EXPECTED_MIGRATION_SHA" ]] || fail "composite migration hash mismatch"
if grep -Eq '202612180001|202612180002|202612180003|202612180004' "$MIGRATION" "$ROLLBACK"; then fail "001-004 migration reference detected"; fi

HOST="${SITEQUBE_PGHOST:-}"; PORT="${SITEQUBE_PGPORT:-5432}"; USER="${SITEQUBE_PGUSER:-}"; DB="${SITEQUBE_PGDATABASE:-postgres}"; CA="${SITEQUBE_CA:-}"; PASSFILE="${PGPASSFILE:-}"
psql_run(){ PGSSLMODE=verify-full PGSSLROOTCERT="$CA" PGPASSFILE="$PASSFILE" psql -X -v ON_ERROR_STOP=1 -h "$HOST" -p "$PORT" -U "$USER" -d "$DB" "$@"; }

echo "PASS: composite-only artifact and frozen application commit $EXPECTED_APP_COMMIT verified"
echo "SQL_SHA256=$EXPECTED_MIGRATION_SHA"
echo "ORDER: 202612190001_po_snapshot_org_composite_fks.sql"
echo "ROLLBACK: rollback-202612190001_po_snapshot_org_composite_fks.sql"
if [[ "${SITEQUBE_APPLY:-0}" != 1 ]]; then echo "DRY-RUN: no Production connection or SQL writes performed"; exit 0; fi
[[ "${SITEQUBE_PRODUCTION_APPROVED:-}" == YES ]] || fail "explicit Production approval required"
[[ -n "$HOST" && -n "$USER" && -f "$CA" && -f "$PASSFILE" ]] || fail "protected database connection variables missing"
psql_run -Atqc "begin read only; select current_setting('transaction_read_only')='on'; rollback;" | grep -qx t || fail "read-only preflight failed"
psql_run -f "$MIGRATION"
echo "PASS: composite-only Production migration applied"
