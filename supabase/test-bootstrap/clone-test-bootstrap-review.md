# Clone TEST bootstrap candidate — NOT READY

Status: **review-only; do not apply**.

Target: the separate `ERP Clone Local` TEST project only. This package does not connect to a database, invoke Supabase CLI, copy the MRC checkout, or copy the raw MRC snapshot into the repository.

## Source boundary

- Structural reference: `/Users/kanikapuri/Documents/siteqube-tenant-clone-checkpoints/mrc-public-schema-with-acl.sql`
- Snapshot SHA-256: `08f78829162801aef2acb850c5b5f8e2560c28d0f475aa149021275ca1608eeb`
- Snapshot is schema-only, but it is MRC’s schema and includes MRC ACL evidence. It is not a security default.
- Clone source: current `supabase/migrations/` files and existing `supabase/test-bootstrap/` review artifacts.

## Candidate decision

No executable `bootstrap.sql` is emitted. A safe install cannot yet be proven because:

The checked-in `phase1-control-plane-bootstrap.sql` is a source-backed control-plane
candidate for review only; its presence does not mean the candidate is approved or
that it may be applied. The static check treats the specifically named
`bootstrap.sql` package as the forbidden executable bootstrap artifact.

1. The snapshot contains 245 tables, 202 functions, 36 triggers, 213 RLS enablements, 18 policies, 843 grants, 176 revokes, and 24 default-privilege statements, but checked-in clone provenance does not establish the final dependency and security state for all of them.
2. MRC ACLs cannot be reused as clone defaults. The clone’s server-mediated access matrix is not closed for every table/function, and no complete least-privilege `storage.objects` policy contract is checked in.
3. The unresolved Pilot RA Bill and purchase-requisition RPCs are intentionally disabled before side effects; they cannot be represented as enabled install dependencies.
4. The snapshot omits managed Auth/Storage internals. TEST must provide those schemas, while application bucket setup and object policies require separate review.

## Safe candidate phases after blockers are resolved

1. **Managed prerequisites** — confirm TEST-managed `auth.users`, `storage.buckets`, required roles, and extensions. Do not create `auth` or `storage` schemas.
2. **Reviewed public foundation** — extract only clone-required structural objects from the snapshot after object-level reconciliation. Exclude MRC-only runtime objects and ACLs.
3. **Clone schema deltas** — apply required table, constraint, index, function, and trigger changes once, in dependency order. Include the organization storage configuration and control-plane objects only after their parent objects exist.
4. **Security layer** — apply only reviewed revokes, server-role grants, RLS enablement, and narrow policies. Do not use `USING (true)` or broad anonymous/authenticated access.
5. **Private Storage configuration** — create only proven private buckets. Do not add an object policy until bucket/key ownership and signed-token behavior are source-proven.
6. **Synthetic reference seeds** — create only catalog/role/permission/module reference rows required by login/onboarding. Create Auth users separately through managed Auth; never seed passwords or real UUIDs.
7. **Verification stop** — check migration history, object ownership, grants, RLS/policies, function execute grants, private buckets, and fail-closed route behavior before any login test.

## Explicitly excluded

- Raw snapshot contents and all MRC ACLs/policies.
- Auth and Storage schemas managed by Supabase.
- Business data, credentials, tokens, passwords, MRC UUIDs, and historical backfills/repairs.
- Blind replay of the 191 migration files.
- Drive/OAuth provisioning and all Drive-dependent callers.
- Enabling the temporarily disabled RPC paths.

The existing parameterized seed template remains documentation only: [phase1-control-plane-seed.sql.template](</Users/kanikapuri/Documents/siteqube-tenant-clone/supabase/test-bootstrap/phase1-control-plane-seed.sql.template).
