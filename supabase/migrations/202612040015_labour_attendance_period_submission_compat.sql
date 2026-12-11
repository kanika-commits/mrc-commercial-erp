begin;

-- Clone-only compatibility for approval reads/submission metadata.  Some
-- clones already have labour_attendance_periods from an earlier foundation
-- and therefore do not receive later columns from CREATE TABLE IF NOT EXISTS.
do $$
begin
  if to_regclass('public.labour_attendance_periods') is null then
    raise exception 'Missing labour_attendance_periods prerequisite.';
  end if;
end $$;

alter table public.labour_attendance_periods
  add column if not exists submitted_by uuid,
  add column if not exists submitted_by_name text,
  add column if not exists submitted_by_email text,
  add column if not exists submitted_at timestamptz;

commit;
