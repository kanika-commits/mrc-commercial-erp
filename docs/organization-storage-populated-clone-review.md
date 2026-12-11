# Populated clone organization-storage prerequisite review

Status: **NOT READY; read-only review only**.

## Approved clone owner baseline

The operator-approved owner baseline for the clone is `postgres` for the
SECURITY DEFINER organization-storage RPCs covered by the preflight. This is
documentation and a read-only comparison baseline only; it does not change
function ownership, roles, or database state. Any RPC owned by another role is
reported as `MISMATCH`.

## Canonical source chain

- `202611260001_organization_storage_configurations.sql` defines the table,
  status index, RLS posture, service-role table grant, and four storage/OAuth
  RPCs.
- `202611270009_organization_google_vault_rpc.sql` defines the four Vault
  credential RPCs and requires Supabase Vault plus the storage table.
- `202611270010_google_drive_file_scope_redesign.sql` is a later alteration of
  the storage check constraint and save RPC; it must not be silently omitted
  if the remote function/constraint is from that revision.
- `202611280001_organization_drive_connection_invitations.sql` and
  `202611280002_organization_drive_invitation_vault_rpc.sql` are invitation
  prerequisites, not part of the minimal storage-table repair.

The remote migration history does not contain these later migration IDs, but
read-only probes show the storage table and storage RPCs exist. The table has
three existing rows, including a pending MRCG row. This proves migration
history drift or an unrecorded/manual application; it does not prove that the
remote definitions match the canonical files.

## Decision

Do not prepare or apply a repair migration yet. Re-running the canonical files
could replace existing RPC definitions, constraints, grants, or policies and
could affect populated tenant storage rows. The safe path requires the
read-only preflight to confirm exact columns, constraints, RLS, policies,
indexes, function signatures/owners/security-definer flags, execute grants,
Vault objects, and the MRCG row.

Run `supabase/test-bootstrap/organization-storage-populated-clone-preflight.sql`
only after confirming project ref `kcuksdrqyfpklgiepwsd`. Separately run the
read-only migration-history command:

```text
npx supabase migration list --remote=kcuksdrqyfpklgiepwsd
```

An independently reviewed reconciliation migration may be prepared only after
the preflight identifies a specific missing object. It must use fail-closed
assertions, preserve all three rows, refuse incompatible existing objects,
and include only that object—not the invitation or later Drive migrations.
