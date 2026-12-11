begin;

-- Clone-only compatibility for an already-existing snapshot table.  The
-- submit RPC writes this aggregate and the prepared table contract requires
-- it; keep this forward-only and idempotent for clones whose table predates
-- the snapshot foundation migration.
do $$
begin
  if to_regclass('public.labour_attendance_submission_versions') is null then
    raise exception 'Missing labour_attendance_submission_versions prerequisite.';
  end if;
end $$;

alter table public.labour_attendance_submission_versions
  add column if not exists eligible_worker_count integer not null default 0,
  add column if not exists present_count integer not null default 0,
  add column if not exists absent_count integer not null default 0,
  add column if not exists half_day_count integer not null default 0,
  add column if not exists incomplete_count integer not null default 0,
  add column if not exists overtime_minutes_total integer not null default 0,
  add column if not exists bonus_minutes_total integer not null default 0;

do $$
begin
  if to_regclass('public.labour_attendance_submission_version_rows') is null then
    raise exception 'Missing labour_attendance_submission_version_rows prerequisite.';
  end if;
end $$;

alter table public.labour_attendance_submission_version_rows
  add column if not exists daily_rate_snapshot numeric,
  add column if not exists attendance_wage_snapshot numeric,
  add column if not exists ot_amount_snapshot numeric,
  add column if not exists bonus_amount_snapshot numeric,
  add column if not exists total_earned_snapshot numeric;

commit;
