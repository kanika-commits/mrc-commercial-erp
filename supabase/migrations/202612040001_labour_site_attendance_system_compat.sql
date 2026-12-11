-- Clone compatibility repair for Labour Configuration.
-- Some clone baselines created labour_site_attendance_policies before the
-- site-level attendance-system column was introduced. Keep this idempotent;
-- deployment must still verify the clone migration baseline before applying.

alter table if exists public.labour_site_attendance_policies
  add column if not exists attendance_system text;

alter table if exists public.labour_site_attendance_policies
  add column if not exists changed_reason text;

do $$
begin
  if to_regclass('public.labour_site_attendance_policies') is not null
     and not exists (
       select 1
       from pg_constraint
       where conname = 'labour_site_attendance_policies_attendance_system_check'
         and conrelid = 'public.labour_site_attendance_policies'::regclass
     ) then
    alter table public.labour_site_attendance_policies
      add constraint labour_site_attendance_policies_attendance_system_check
      check (
        attendance_system is null
        or attendance_system in ('standard', 'site_in_engineer')
      );
  end if;
end $$;
