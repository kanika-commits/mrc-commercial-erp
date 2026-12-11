# Phase 1 control-plane schema manifest

Review-only manifest for the separate TEST project. It is not an executable bootstrap.

Required existing source migrations, in dependency order:

1. The reviewed public foundation containing `organizations`, `companies`, `sites`, `profiles`, `roles`, `user_roles`, and `user_access_assignments`.
2. `202609090005_siteqube_platform_phase1_bootstrap_compatibility.sql` for `organization_memberships`, `organization_modules`, and `organization_domains` security/schema compatibility.
3. `202609070007_tenant_branding.sql` for `organization_branding` and the existing managed branding bucket reference.
4. `202611260002_provision_organization_control_plane.sql` for the transactional public control-plane provisioning RPC.

Managed `auth` and `storage` schemas are prerequisites, not application objects to recreate. The Platform Owner Auth user must already exist; the parameterized seed template supplies no password or credential.

The package is not install-ready until the public foundation, grants, RLS policies, function dependencies, and Storage object policies are reconciled against the ACL-inclusive snapshot.

## Current candidate decision

No executable Phase 1 SQL is emitted. The source proves the required table names and the service-role-only security changes for `organization_memberships`, `organization_modules`, and `organization_domains`, but it does not prove a complete safe policy/grant state for the whole login path:

- `organizations`, `companies`, and `sites` require their exact baseline definitions and least-privilege access contract from the reviewed public foundation.
- `organization_branding` has an RLS enablement in its source migration, but a complete policy/grant contract is not established by the checked-in Phase 1 source.
- The snapshot contains control-plane tables and ACLs, but a subset extraction would risk omitting dependent constraints, functions, triggers, or effective policy state; the raw snapshot cannot be copied as a substitute.
- The candidate provisioning RPC is source-reviewed and tested at the handler/source-contract level, but live PostgreSQL rollback, function grants, and RLS behavior remain unverified.

The parameterized seed template is therefore documentation for a later reviewed SQL Editor run, not an install-ready script. It requires a pre-created synthetic Auth user and a verified Platform Owner identity and contains no password or real UUID.
