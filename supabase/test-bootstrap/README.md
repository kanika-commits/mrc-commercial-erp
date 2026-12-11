# Clone TEST bootstrap candidate

Status: **review-only Phase 1 candidate; not applied**

This directory contains planning artifacts plus a minimal Phase 1 control-plane candidate for the separate `ERP Clone Local` TEST project. The raw MRC snapshot remains outside this repository at:

`/Users/kanikapuri/Documents/siteqube-tenant-clone-checkpoints/mrc-public-schema-only.sql`

No database, Supabase CLI, migration, seed, or remote project was accessed.

Files:

- `manifest.md` — source reconciliation and object disposition.
- `migration-disposition.md` — one row for each of the 191 migration files.
- `phase1-schema-manifest.md` — control-plane dependency order and prerequisites.
- `phase1-control-plane-seed.sql.template` — parameterized synthetic seed template; not applied.
- `full-baseline-assessment.md` — read-only assessment of whether the ACL snapshot can be the complete clone base.
- `historical-schema-path-assessment.md` — read-only assessment of the local Git historical-schema clean-install path.
- `execution-plan.md` — gated TEST-project order and verification steps.
- `clone-test-bootstrap-review.md` — current NOT READY decision and phase gates.
- `clone-test-bootstrap-object-manifest.md` — object-level source/disposition manifest.
- `clone-test-bootstrap-execution-checklist.md` — TEST-only future execution checklist.

The `phase1-control-plane-bootstrap.sql` file is intentionally limited to the login/onboarding control plane; it is not a replacement for the full ERP schema and must not be replayed as the 191-migration chain.

`scripts/test-bootstrap-candidate.mjs` checks that the review-only package remains explicitly blocked and that no executable bootstrap is emitted while the security prerequisites are unresolved.

The full ERP bootstrap remains **do not apply**: the hosted TEST managed Auth/Storage dependencies are present, but the public application baseline, tenant-specific deltas, ACL/RLS parity, function/trigger compatibility, and data-dependent migration order are not all proven.

Phase 1 is a separate review-only candidate: its control-plane schema, service-role-only provisioning RPC, and parameterized seed template are source-backed for manual TEST-project review. ERP business modules still require their own schema setup.
