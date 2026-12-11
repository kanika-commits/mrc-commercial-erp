# Full public-schema baseline assessment

Review-only assessment for the separate `ERP Clone Local` TEST project. No SQL is included or applied.

## Evidence

- Snapshot: `/Users/kanikapuri/Documents/siteqube-tenant-clone-checkpoints/mrc-public-schema-with-acl.sql`
- Snapshot SHA-256: `08f78829162801aef2acb850c5b5f8e2560c28d0f475aa149021275ca1608eeb`
- Hosted TEST state: empty `public`; managed `auth.users` and `storage.buckets` exist.
- Snapshot contains no table data statements, but includes ACL statements.

Static snapshot counts: 245 tables, 3 sequences, 202 function definitions, 36 triggers, 18 policies, 213 RLS enablements, 843 grants, 176 revokes, 24 default-privilege statements, 0 extension DDL, 10 Auth references, and 0 Storage-schema references.

## Baseline decision

The complete snapshot cannot safely serve as the clone base from checked-in evidence. It is a schema reference, not a proven clone baseline.

Specific blockers:

1. Function provenance is unresolved: 88 of the snapshot’s parsed function names have no corresponding clone migration evidence. Their ownership, security settings, dependencies, and MRC-only maintenance behavior are not established.
2. Trigger provenance is unresolved: 18 of the snapshot’s parsed trigger names have no corresponding clone migration evidence. Trigger order and dependent function availability are not established.
3. Extension prerequisites are unresolved: the snapshot contains no `CREATE EXTENSION` statements, while 73 clone migration files reference extension-backed functionality or UUID generation.
4. RLS coverage cannot be proven from the snapshot as a final clone policy state: 18 policies cover only 12 parsed tables, while the snapshot enables RLS on 213 tables. The remaining tables require an explicit policy/grant decision; absence of a parsed policy is not treated as safe.
5. ACL provenance is unresolved: the snapshot’s 843 grants, 176 revokes, and 24 default-privilege statements are effective ACL evidence, but cannot be attributed safely to clone-required behavior versus MRC-specific runtime configuration.
6. Managed Storage is present in TEST but absent from the snapshot. The 30 Storage-related clone migrations must be separated into bucket creation, object policies, and application references before inclusion.
7. Clone deltas remain required: `organization_storage_configurations`, the tenant/RPC functions identified in the existing disposition, and `202611260002_provision_organization_control_plane.sql` are not all represented by the snapshot.

## Exclusions required for any future package

- Raw snapshot contents and any MRC-specific runtime object whose clone ownership cannot be proven.
- Auth and Storage schemas managed by Supabase.
- Historical backfills, repairs, and business data.
- ACLs or policies copied without a least-privilege clone decision.
- Functions/triggers without verified dependency, `SECURITY DEFINER`, `search_path`, and execute-grant review.

## Safe next order

1. Build a reviewed public foundation from source-backed definitions only.
2. Verify required extensions and managed Auth/Storage prerequisites.
3. Apply tenant/security deltas, including the provisioning RPC, with explicit grants and RLS decisions.
4. Reconcile Storage bucket/object policies.
5. Apply only synthetic login/onboarding reference seeds.
6. Verify objects, policies, grants, and rollback behavior before any hosted TEST execution.

No restore package or executable bootstrap SQL is produced until these specific blockers are resolved.
