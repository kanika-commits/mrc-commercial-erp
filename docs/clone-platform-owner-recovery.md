# Clone Platform Owner recovery package

Status: review-only; the clone readiness gate remains **NOT READY**.

Scope is limited to Supabase project `kcuksdrqyfpklgiepwsd`. The package does
not use the empty-database Phase 1 seed and does not provision `LOCALTEST`,
organizations, companies, sites, domains, modules, tenant roles, or tenant
assignments.

## Review order

1. Confirm the dashboard project is `ERP Clone Local` with ref
   `kcuksdrqyfpklgiepwsd`; do not run against MRC Production.
2. Run `supabase/test-bootstrap/clone-platform-owner-recovery-preflight.sql`
   read-only. It must show the reviewed tables/columns, active MRCG clone
   organization, Vault schema objects, OAuth Vault routines, and the existing
   organization storage row.
3. Independently verify the target Auth user in managed Supabase Auth and
   confirm an active clone `profiles` row. Do not place email, password, or
   tokens in the template.
4. Obtain an operator approval reference from the clone owner. This is not a
   client authorization and cannot be supplied by the browser.
5. Substitute only the target Auth UUID and approval reference in the recovery
   template. Review the insert and audit row, then explicitly replace the
   commented `COMMIT` only after approval. Otherwise `ROLLBACK`.

## Effects

The transaction can insert at most one `user_roles` row for the supplied Auth
user, the existing active global `platform_owner` role, and `organization_id`
NULL. It writes one global audit record. It cannot create or update tenant
objects, role catalog rows, memberships, assignments, modules, storage
configuration, or Drive data.

Any error rolls back the transaction. A post-commit rollback template removes
only the exact global assignment; the audit record is retained.

## Post-recovery verification

Use the authenticated clone admin path to confirm the target has active global
Platform Owner access, then confirm the MRCG OAuth callback’s authorization
predicate passes. Do not retry OAuth until Vault/storage prerequisites and this
verification are complete.
