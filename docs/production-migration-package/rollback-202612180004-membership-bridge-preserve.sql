-- Non-destructive rollback package for 202612180004.
-- Default action is preservation: no memberships or manifests are deleted.
-- Any removal requires separately approved manifest IDs and dependency checks.
begin read only;
select to_regclass('public.legacy_scoped_membership_bridge_manifest') as manifest_table,
       count(*) as bridge_rows
from public.legacy_scoped_membership_bridge_manifest;
rollback;
