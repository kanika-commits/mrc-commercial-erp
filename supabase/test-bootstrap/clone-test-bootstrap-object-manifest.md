# Clone TEST bootstrap object manifest

This manifest is a source-backed disposition, not executable SQL.

| Object/change family | Source | Candidate disposition | Reason |
|---|---|---|---|
| Core public tables, constraints, indexes | ACL-inclusive snapshot, cross-checked against clone migrations | structural reference only | Snapshot is MRC-owned; exact clone extraction and dependency order are not proven. |
| MRC grants, revokes, default privileges | ACL-inclusive snapshot | excluded | ACL provenance is MRC-specific and cannot be used as clone security defaults. |
| RLS enablements and policies | snapshot plus migration source | security review required | 213 enablements and 18 policies do not establish a complete final clone policy state. |
| Functions and triggers | snapshot plus matching migration definitions | selective delta only after review | Snapshot includes functions/triggers without complete clone provenance and ordering evidence. |
| `organization_storage_configurations` | `202611260001_organization_storage_configurations.sql` | required clone delta, unapplied | Depends on `organizations`; provider/vault and Storage policy prerequisites remain unresolved. |
| Control-plane provisioning RPC | `202611260002_provision_organization_control_plane.sql` | required clone delta, unapplied | Depends on organizations, companies, sites, profiles, roles, Auth, domains, branding, and modules; live rollback/grant/RLS proof is unavailable. |
| Organization employee-code RPC `next_employee_code_for_organization` | `202611260004_employee_code_organization_scope.sql` | required clone delta, unapplied | Application callers use it; server-role execute only. |
| Organization-bound revision approval RPC | `202611260005_harden_pilot_revision_approval_scope.sql` | required clone delta, unapplied | Application caller uses it; old one-argument signature is removed by the source migration. |
| Labour organization RPC migrations | `202611250001`–`202611250003` | required clone deltas, unapplied | Existing Labour callers/tests depend on them; SQL execution and final grants remain unverified. |
| Pilot RA Bill approval/send-back/delete | checked-in RPC migrations and current route guards | disabled | Routes return 503 before RPCs or mutations until SQL ownership is independently bound. |
| Purchase requisition create/approval | checked-in RPC migrations and current route guards | disabled | Routes return 503 before RPCs or mutations until all replacement RPCs have consistent organization checks. |
| Private application buckets | bucket migrations, including PO template bucket | conditional | Bucket creation is source-backed; object policy and final grants are not. |
| `storage.objects` policies | checked-in migrations | unresolved/excluded | No complete narrow policy set is present; no policy is invented. |
| Managed Auth/Storage schemas | TEST project prerequisite | excluded from package | Supabase-managed objects already exist and must not be recreated. |
| Synthetic login/onboarding seed | existing parameterized template | separate manual seed after schema approval | Requires managed Auth users and reviewed control-plane schema; contains no credentials. |
| Historical backfills/repairs | migration disposition | excluded on empty TEST | They assume existing business rows and are not needed for a synthetic clean install. |
