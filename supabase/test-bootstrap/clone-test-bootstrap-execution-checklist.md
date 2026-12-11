# Clone TEST bootstrap execution checklist

This is a future, gated checklist for `ERP Clone Local` only. It must not be run until the review status changes from NOT READY.

## Before any hosted action

- Confirm the target Supabase project reference out of band; do not use MRC values.
- Confirm `public` is empty and managed `auth.users`/`storage.buckets` exist.
- Preserve the snapshot checksum recorded in `clone-test-bootstrap-review.md`.
- Obtain approval for the exact candidate SQL and security manifest.

## Phase gates

1. Install the reviewed public foundation only.
2. Verify tables, constraints, indexes, functions, triggers, ownership, extensions, and migration history.
3. Install clone tenant/control-plane deltas once.
4. Verify RLS enablement, every policy, revokes, server-role grants, function execute grants, and safe default privileges.
5. Create only reviewed private buckets; verify object policies and signed-token key scope.
6. Apply synthetic reference seeds. Create Auth users through managed Auth without storing credentials in SQL.
7. Verify localhost hostname resolution, branding, active membership, module entitlements, Platform Owner global behavior, and cross-tenant rejection.

Stop immediately if any phase produces an unexpected object, policy, grant, function signature, trigger dependency, or data mutation.

## Current stop condition

Do not apply anything. The package remains blocked by the incomplete public foundation/security extraction, unresolved `storage.objects` policies, and disabled RPC families listed in the object manifest.
