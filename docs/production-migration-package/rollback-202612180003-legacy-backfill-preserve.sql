-- Non-destructive rollback package for 202612180003.
-- Default action is preservation: no employee links or manifests are deleted.
-- Any removal requires separately approved manifest IDs and dependency checks.
begin read only;
select to_regclass('public.hr_employee_user_link_backfill_manifest') as manifest_table,
       count(*) as backfill_rows
from public.hr_employee_user_link_backfill_manifest;
rollback;
