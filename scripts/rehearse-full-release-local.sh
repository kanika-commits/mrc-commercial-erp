#!/usr/bin/env bash
set -euo pipefail

# Local-only release rehearsal. This script never reads .env files, never uses
# Supabase credentials, and binds PostgreSQL to a private Unix socket.
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
command -v /opt/homebrew/bin/initdb >/dev/null || { echo 'ERROR: Homebrew PostgreSQL initdb is required' >&2; exit 2; }
command -v /opt/homebrew/bin/pg_ctl >/dev/null || { echo 'ERROR: Homebrew PostgreSQL pg_ctl is required' >&2; exit 2; }
command -v /opt/homebrew/bin/psql >/dev/null || { echo 'ERROR: Homebrew PostgreSQL psql is required' >&2; exit 2; }

for v in PGHOST PGPORT PGUSER PGDATABASE PGPASSWORD PGPASSFILE PGSSLMODE PGSSLROOTCERT DATABASE_URL SUPABASE_DB_URL POSTGRES_URL; do
  unset "$v"
done

TMP_ROOT="$(mktemp -d "${TMPDIR:-/tmp}/siteqube-full-release.XXXXXX")"
PGDATA="$TMP_ROOT/data"
PGSOCKET="$TMP_ROOT/socket"
FAKEBIN="$TMP_ROOT/bin"
HARNESS="$TMP_ROOT/harness.sh"
EXPECTED='ba06ba30364c7519fe16a4ac604d3736914a9d408c4241f162678702b55fa8e2'
REQUIRED_FILES=(
  "$ROOT/supabase/migrations/202612180004_legacy_scoped_membership_bridge.sql"
  "$ROOT/supabase/migrations/202612180002_hr_employee_user_links.sql"
  "$ROOT/supabase/migrations/202612180003_hr_employee_user_links_legacy_backfill.sql"
  "$ROOT/supabase/migrations/202612010020_hr_employee_company_assignments_foundation.sql"
  "$ROOT/supabase/migrations/202612180001_company_assignment_snapshot_compat_scoped.sql"
  "$ROOT/docs/production-migration-package/202612190001_po_snapshot_org_composite_fks.sql"
  "$ROOT/docs/production-migration-package/rollback-202612180001-company-assignment-compat-ba06.sql"
)

for required in "${REQUIRED_FILES[@]}"; do
  [[ -r "$required" ]] || { echo "ERROR: required rehearsal file is missing: $required" >&2; exit 2; }
done

if [[ "${REHEARSAL_FORCE_FAILURE:-0}" == '1' ]]; then
  echo 'ERROR: deliberate rehearsal failure test' >&2
  exit 97
fi

cleanup() {
  rc=$?
  set +e
  /opt/homebrew/bin/pg_ctl -D "$PGDATA" -m fast -w stop >/dev/null 2>&1 || true
  rm -rf "$TMP_ROOT"
  exit "$rc"
}
trap cleanup EXIT INT TERM

mkdir -p "$PGSOCKET" "$FAKEBIN"
/opt/homebrew/bin/initdb -D "$PGDATA" -U postgres -A trust --no-locale >/dev/null
cat >> "$PGDATA/postgresql.conf" <<EOF
listen_addresses = ''
unix_socket_directories = '$PGSOCKET'
dynamic_shared_memory_type = mmap
EOF
/opt/homebrew/bin/pg_ctl -D "$PGDATA" -o '-p 55439' -w start >/dev/null

export PGHOST="$PGSOCKET"
export PGPORT=55439
export PGUSER=postgres
export PGDATABASE=postgres

/opt/homebrew/bin/psql -v ON_ERROR_STOP=1 <<'SQL'
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin;
  end if;
end
$$;
select case when count(*) = 3 then 'PASS: Supabase test roles present'
            else 'FAIL: Supabase test roles incomplete' end
from pg_roles
where rolname in ('anon', 'authenticated', 'service_role');
SQL
export LIVE_PO_FUNCTION_SHA256="$EXPECTED"
export LIVE_PO_FUNCTION_FILE="$ROOT/docs/production-migration-package/rollback-202612180001-company-assignment-compat-ba06.sql"

if [[ "$LIVE_PO_FUNCTION_FILE" == *Production* || "$LIVE_PO_FUNCTION_FILE" == *.env* ]]; then
  echo 'ERROR: unsafe baseline path' >&2
  exit 3
fi

# Minimal Docker CLI shim: the existing harness continues to provide its
# fixture and behavioral assertions, while all database calls stay local.
cat > "$FAKEBIN/docker" <<'SHIM'
#!/usr/bin/env bash
set -euo pipefail
cmd="${1:-}"
shift || true
# The existing behavioral harness prepends `--context desktop-linux` to every
# Docker call. In local mode this is only a compatibility token; no Docker
# binary or daemon is used.
if [[ "$cmd" == '--context' ]]; then
  shift # context name
  cmd="${1:-}"
  shift || true
fi
case "$cmd" in
  run) exit 0 ;;
  rm) exit 0 ;;
  exec)
    [[ "${1:-}" == '-i' ]] && shift
    shift # disposable container name
    if [[ "${1:-}" == 'pg_isready' ]]; then
      shift
      exec /opt/homebrew/bin/pg_isready -h "$PGHOST" -p "$PGPORT" "$@"
    fi
    if [[ "${1:-}" == 'psql' ]]; then
      shift
      exec /opt/homebrew/bin/psql -h "$PGHOST" -p "$PGPORT" "$@"
    fi
    echo 'unsupported docker shim command' >&2
    exit 127
    ;;
  *) echo 'unsupported docker shim operation' >&2; exit 127 ;;
esac
SHIM
chmod 700 "$FAKEBIN/docker"

# Insert the separate composite-FK proposal immediately after scoped 001 in a
# temporary copy. The repository migrations themselves are not changed.
awk -v root="$ROOT" '
  /^ROOT=/ {
    print "ROOT=\"" root "\"; NAME=\"siteqube-sixarg-local-$$\"; D=(docker --context local); RC=0"
    next
  }
  /psql_exec < "\$ROOT\/supabase\/migrations\/202612180001_company_assignment_snapshot_compat_scoped.sql"/ {
    scoped++
    print
    print "psql_exec < \"$ROOT/docs/production-migration-package/202612190001_po_snapshot_org_composite_fks.sql\""
    next
  }
  /psql_exec < "\$ROOT\/docs\/production-migration-package\/rollback-202612180001-company-assignment-compat.sql"/ {
    print "psql_exec -c \"alter table public.procurement_purchase_orders drop constraint if exists procurement_po_approved_employee_org_fk, drop constraint if exists procurement_po_approved_designation_org_fk, drop constraint if exists procurement_po_approved_signature_org_fk; drop index if exists hr_employees_org_id_uidx; drop index if exists hr_designations_org_id_uidx; drop index if exists employee_signature_profiles_org_id_uidx;\""
    print "psql_exec < \"$LIVE_PO_FUNCTION_FILE\""
    next
  }
  { print }
' "$ROOT/scripts/run-six-argument-po-compat-rehearsal.sh" > "$HARNESS"
chmod 700 "$HARNESS"

echo 'PASS: isolated PostgreSQL cluster started on private Unix socket' >&2
PATH="$FAKEBIN:$PATH" DOCKER_CONTEXT=local bash "$HARNESS"
echo 'PASS: full local release rehearsal completed' >&2
