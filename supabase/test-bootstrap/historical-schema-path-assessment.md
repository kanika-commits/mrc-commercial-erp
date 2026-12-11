# Historical schema clean-install path assessment

Review-only assessment of the clone-local Git object:

`b57751fb4faeb7f263f75efd5369391da352e2c7:supabase_schema.sql`

Historical schema SHA-256: `ef3f728a8439e33cfaa56fb3194522034ac619d576f7128f6a18600d1aab6967`

No SQL was executed or copied into the repository.

## Historical foundation evidence

The historical file contains approximately 33 tables, 0 sequences, 0 functions, 0 triggers, 0 policies, 6 RLS enablements, 106 grants, and no extension DDL. It contains no table-data statements and no Auth or Storage schema definitions/references. It is therefore a partial core schema, not a complete Supabase application baseline.

The historical file has source evidence for some core objects such as organizations, companies, sites, profiles, roles, user roles, and user access assignments, but does not define the current login/onboarding objects `organization_domains`, `organization_memberships`, or `organization_branding`. `organization_modules` is referenced and must be reconciled against the later Phase 1 migrations rather than assumed complete.

## Migration-chain implications

The current clone source contains 191 migrations before the separate candidate provisioning migration. The migration chain adds approximately 143 table definitions, 115 function definitions, and 19 trigger definitions, plus RLS/grant/revoke, Storage, Auth, and tenant-specific changes. The first migrations include `ALTER TABLE`, function, or data-dependent operations, so the historical file cannot be followed blindly without dependency ordering and compatibility checks.

Required prerequisites:

1. Managed Auth and Storage must already exist in TEST; do not recreate their schemas.
2. Verify required extensions/UUID generation before any table creation; neither the historical file nor the migrations provide a single proven extension bootstrap.
3. Apply the historical core only after reviewing its grants and RLS against the clone’s least-privilege requirements.
4. Apply schema migrations in timestamp order, excluding historical backfills/repairs and separately reviewing Storage/Auth references.
5. Apply `202609090005_siteqube_platform_phase1_bootstrap_compatibility.sql`, `202609070007_tenant_branding.sql`, and the candidate provisioning RPC only after their parent objects exist.
6. Apply only synthetic reference/permission seeds required for login/onboarding.

## Exact blockers to an executable candidate

- The historical file has no functions, triggers, or policies, so later migration dependencies and final security state are not proven by the baseline.
- It lacks `organization_domains`, `organization_memberships`, and `organization_branding`, which the current resolver, branding, and onboarding code require.
- It has no extension DDL while the migration chain depends on extension-backed UUID/function behavior.
- Its 106 grants and 6 RLS enablements do not establish final policy coverage for the expanded tenant schema.
- Managed Auth/Storage are external prerequisites; the historical file does not define or configure them.
- The chain includes data-dependent backfills/repairs that cannot be safely run against a blank database without changing their behavior.
- The candidate `202611260002_provision_organization_control_plane.sql` depends on the later Phase 1 control-plane tables and is not a substitute for the missing foundation.

## Decision

No executable historical-baseline package is produced. The safe next artifact is a reviewed foundation assembled from the historical core plus selected migration definitions, with explicit extension, RLS, grant, function, trigger, Auth/Storage, and seed decisions. Until those decisions are source-proven, the TEST project must remain unapplied.
