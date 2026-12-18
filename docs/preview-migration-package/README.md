# Preview migration package

Apply only in this order to the isolated Preview project:

1. `202612010020_hr_employee_company_assignments_foundation.sql`
2. `202612180002_hr_employee_user_links.sql`
3. `202612180001_company_assignment_snapshot_compat_scoped.sql`

The historical `202612180001_company_assignment_snapshot_compat.sql` is
intentionally excluded. The rehearsal harness references only the scoped
compatibility migration and fails closed if the baseline function hash does
not match the captured Production hash.

`202609100006_procurement_po_retire_legacy_template_gate.sql` is Preview-only
and guarded by the captured Preview PO RPC hash. It is not part of the
Production order where the legacy gate is already absent.

Rollback must restore the captured six-argument PO function definition and
grants, preserve assignment/link/snapshot rows, and refuse destructive link
rollback while explicit link rows remain.
