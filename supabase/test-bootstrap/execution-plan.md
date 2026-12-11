# Separate TEST-project execution plan

This is a gated plan for `ERP Clone Local` only. It is not an instruction to connect to MRC or any other project.

## Gate 0 — local preparation

1. If using Supabase CLI/local emulation later, restore or create a reviewed `supabase/config.toml`; it is not required for a manually reviewed hosted SQL Editor plan.
2. Confirm the target project identity out of band before any hosted operation.
3. Prefer a disposable local Supabase stack for dry-run validation.
4. Do not use `supabase link`, `db push`, or a remote migration command until the package is approved.

## Gate 1 — managed dependencies

The hosted TEST project has already confirmed Supabase-managed `auth.users` and `storage.buckets` exist. Verify those dependencies and required extensions/roles in the approved workflow, but do not recreate `auth` or `storage` internals in application SQL.

## Gate 2 — reviewed foundation

Create a reviewed foundational migration from the snapshot’s public ERP definitions. It must:

- contain no business data;
- exclude MRC-specific runtime/maintenance objects;
- preserve only approved public tables, constraints, indexes, functions, and triggers;
- document every policy and privilege decision;
- avoid silently copying the raw snapshot.

This gate is currently blocked and no foundation SQL is supplied by this package.

## Gate 3 — ordered clone changes

After Gate 2 approval, apply all 187 tracked migrations once in lexical timestamp order. Then review and apply the four currently untracked migrations in timestamp order. Never skip a migration because its object names appear in the snapshot; verify its column, constraint, function, trigger, RLS, grant, and Storage effect first.

## Gate 4 — verification

Verify, without business data:

- migration history and object ownership;
- required tables, columns, constraints, indexes, functions, and triggers;
- RLS enabled on every intended tenant table;
- exact policy predicates and absence of broad unintended access;
- effective grants for `anon`, `authenticated`, and `service_role`;
- Storage buckets and private/public settings;
- Auth references and required foreign keys;
- organization-storage configuration remaining pending until real provider verification.

## Gate 5 — synthetic seed

Only after Gates 1–4 pass, run the existing synthetic local workspace seed. Confirm that it uses synthetic organization/user identifiers and performs no external provider calls.

## Focused blocker disposition

The 18 data-dependent migrations are not one executable seed set: six are clean-install schema/index effects, seven are reference/permission seeds requiring idempotence and scope review, and five are existing-row backfills/repairs excluded from a blank-database bootstrap. The exact filenames and reasons are recorded in `manifest.md`.

The candidate remains unapplied because the following exact compatibility decisions are open:

- Whether the ACL-inclusive snapshot’s 843 grants, 176 revokes, and 24 default-privilege statements match the effective least-privilege grants required by the 116 grant-bearing and 86 revoke-bearing migration files.
- Whether all 18 snapshot policies and 213 RLS enablements match the policy construction and tenant predicates in the 48 RLS-related migration files.
- Whether the seven snapshot-missing functions and `organization_storage_configurations` can be ordered with their dependencies and safe `SECURITY DEFINER`/`search_path`/execute-grant contracts.
- Which of the 30 Storage-related migrations create application buckets or policies versus referencing managed Storage objects, and whether their object policies are safe in the empty TEST project.
- Which reference/permission seed rows are globally defined versus organization-scoped, and whether each seed is idempotent with synthetic identifiers only.

## Current blockers

- No proven clean foundational migration exists.
- The snapshot omits Auth/Storage internals, although the hosted TEST project provides the managed `auth.users` and `storage.buckets` objects.
- `public` is empty in TEST, including no `public.organizations`; the reviewed public application baseline is still missing.
- Snapshot grants/policies are not equivalent to the migration chain.
- The ACL-inclusive snapshot supplies effective grant/revoke evidence, but source-to-snapshot provenance, role ownership, policy ordering, and parity remain unresolved.
- Function and trigger compatibility has not been proven.
- Local CLI configuration (`supabase/config.toml`) is absent; this affects local CLI emulation only, not a hosted SQL Editor plan.

Until these blockers are resolved by review, `bootstrap.sql` must remain absent and no SQL should be applied to the separate TEST project.

The existing `organization_modules` model is the module-control prerequisite; do not add a second table. Before enabling per-organization switches, review API callers for entitlement checks using the verified organization and preserve the existing service-role/RLS boundary.

The candidate `202611260002_provision_organization_control_plane.sql` is additive and review-only; it is outside the existing 191-migration disposition and must not be applied until its dependency and security gates pass.

## Phase 1 control-plane gate

Before any Phase 1 SQL can be drafted, the TEST package must account for the actual app dependency chain: active `organizations` plus `organization_domains` for hostname resolution; `organization_branding` for login branding; `profiles`, `roles`, `user_roles`, and `user_access_assignments` for authorization; `companies` and organization-level `sites` for onboarding; and `organization_modules` plus global `erp_module_groups`/`erp_modules` for module availability. Managed Auth is used only for the tenant Super Admin account and is not recreated.

The current onboarding route does not atomically create the domain, site, branding, or module-entitlement records. Until those records have a reviewed source-backed setup contract and matching constraints/RLS/grants, no partial Phase 1 SQL should be applied.
