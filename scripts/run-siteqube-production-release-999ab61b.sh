#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

# Candidate-specific guarded runner. Dry-run is mandatory unless both explicit
# approval flags are set. This runner never invokes migrations 100 or 99.
ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
EXPECTED_PROJECT="rlaxitbdtenbnlcpeazv"
EXPECTED_RECOVERY="dpl_HLQtZLpSZYrZwSG3tVk57pGxkqc7"
MIG_DIR="$ROOT_DIR/supabase/migrations"

declare -a FILES=(
  "$MIG_DIR/202612180004_legacy_scoped_membership_bridge.sql"
  "$MIG_DIR/202612180002_hr_employee_user_links.sql"
  "$MIG_DIR/202612180003_hr_employee_user_links_legacy_backfill.sql"
  "$MIG_DIR/202612180001_company_assignment_snapshot_compat_scoped.sql"
  "$ROOT_DIR/docs/production-migration-package/202612190001_po_snapshot_org_composite_fks.sql"
)
declare -a HASHES=(
  79a6ab41884ccba242f40247ebede9dc1bf13dfbb9cc6f36f377d7d900ffae86
  8a5b7778f132298e2c1d00511f7dc3524178747e956092d78cfaabc17607f997
  0f57967d3c1fe850cd2b876b8e72ca868ff648c280534241253983f6c787599c
  4d2b367077b30d62fa6541c7eac031a9979853cbc43a5140729a27ab140b749d
  aa883d7b724349f43a241c483f940e0c0424c9877ce7220db3c6e322f9a79a7f
)

fail(){ echo "FAIL: $*" >&2; exit 2; }
[[ "${SITEQUBE_PROJECT_REF:-}" == "$EXPECTED_PROJECT" ]] || fail "set SITEQUBE_PROJECT_REF=$EXPECTED_PROJECT"
[[ "${SITEQUBE_RECOVERY_DEPLOYMENT:-}" == "$EXPECTED_RECOVERY" ]] || fail "set approved recovery deployment"

for i in 0 1 2 3 4; do
  [[ -f "${FILES[$i]}" ]] || fail "missing migration ${FILES[$i]}"
  actual="$(shasum -a 256 "${FILES[$i]}" | awk '{print $1}')"
  [[ "$actual" == "${HASHES[$i]}" ]] || fail "hash mismatch: ${FILES[$i]}"
done

if rg -n '202612010020|202609100016|100_|99_|38cdbfc1' "${FILES[@]}" >/dev/null; then
  fail "unexpected migration dependency or recovery reference detected"
fi

HOST="${SITEQUBE_PGHOST:-}"
PORT="${SITEQUBE_PGPORT:-5432}"
USER="${SITEQUBE_PGUSER:-}"
DB="${SITEQUBE_PGDATABASE:-postgres}"
CA="${SITEQUBE_CA:-}"
PASSFILE="${PGPASSFILE:-}"
DISPOSABLE="${SITEQUBE_DISPOSABLE:-0}"
ROLLBACK_001="$ROOT_DIR/docs/production-migration-package/rollback-202612180001-company-assignment-compat-ba06.sql"
APPLIED_001=0
APPLIED_COMPOSITE=0

psql_run(){
  if [[ "$DISPOSABLE" == 1 ]]; then
    PGPASSFILE="$PASSFILE" psql -X -v ON_ERROR_STOP=1 -h "$HOST" -p "$PORT" -U "$USER" -d "$DB" "$@"
  else
    PGSSLMODE=verify-full PGSSLROOTCERT="$CA" PGPASSFILE="$PASSFILE" \
      psql -X -v ON_ERROR_STOP=1 -h "$HOST" -p "$PORT" -U "$USER" -d "$DB" "$@"
  fi
}

preflight(){
  [[ "$HOST" != "" && "$USER" != "" ]] || fail "database connection variables missing"
  if [[ "$DISPOSABLE" != 1 ]]; then
    [[ -f "$CA" && -f "$PASSFILE" ]] || fail "protected CA or password file missing"
  fi
  # Read-only verification is deliberately isolated from the later write
  # transaction. A writable target must not be rejected merely because the
  # verification transaction itself was read-only.
  psql_run -Atqc "begin read only; select current_setting('transaction_read_only')='on'; rollback;" | grep -qx t || fail "read-only verification transaction failed"
  psql_run -Atqc "select current_setting('transaction_read_only')='off';" | grep -qx t || fail "target is not writable for the approved migration phase"
  psql_run -Atqc "select to_regclass('public.organization_memberships') is not null and to_regclass('public.user_access_assignments') is not null and to_regclass('public.hr_employee_company_assignments') is not null" | grep -qx t || fail "required prerequisites missing"
}

echo "PASS: candidate, project, recovery target, allowlist and SQL hashes verified"
echo "ORDER: 004 002 003 001_scoped composite_fk"
echo "ROLLBACK: preserve 004/003/002 manifests and data; remove release composite constraints; restore 001 RPC artifact"

if [[ "${SITEQUBE_APPLY:-0}" != "1" ]]; then
  echo "DRY-RUN: no Production connection or SQL writes performed"
  exit 0
fi
[[ "${SITEQUBE_PRODUCTION_APPROVED:-}" == "YES" ]] || fail "explicit Production approval required"
preflight
cleanup(){
  rc=$?
  set +e
  if (( rc != 0 )) && (( APPLIED_001 == 1 )) && [[ "${SITEQUBE_AUTO_ROLLBACK:-0}" == "1" ]]; then
    if (( APPLIED_COMPOSITE == 1 )); then
      echo "ROLLBACK: removing release composite constraints and indexes" >&2
      psql_run -c "alter table public.procurement_purchase_orders drop constraint if exists procurement_po_approved_employee_org_fk, drop constraint if exists procurement_po_approved_designation_org_fk, drop constraint if exists procurement_po_approved_signature_org_fk; drop index if exists hr_employees_org_id_uidx; drop index if exists hr_designations_org_id_uidx; drop index if exists employee_signature_profiles_org_id_uidx;" || echo "ROLLBACK_COMPOSITE_FAILED=1" >&2
    fi
    echo "ROLLBACK: restoring scoped 001 RPC artifact" >&2
    psql_run -f "$ROLLBACK_001" >/dev/null || echo "ROLLBACK_FAILED=1" >&2
  fi
  exit "$rc"
}
trap cleanup EXIT INT TERM
for i in 0 1 2 3 4; do
  echo "APPLY: ${FILES[$i]}"
  psql_run -f "${FILES[$i]}"
  if [[ "$i" == 3 ]]; then APPLIED_001=1; fi
  if [[ "$i" == 4 ]]; then APPLIED_COMPOSITE=1; fi
  if [[ "$DISPOSABLE" == 1 && "${SITEQUBE_TEST_FAIL_AFTER:-}" == "$((i + 1))" ]]; then
    fail "disposable failure hook after migration $((i + 1))"
  fi
done
echo "PASS: approved four-migration sequence completed"
