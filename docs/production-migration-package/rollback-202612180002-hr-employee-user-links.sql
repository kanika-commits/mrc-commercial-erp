begin;
do $$
begin
  if exists (select 1 from public.hr_employee_user_links limit 1) then
    raise exception 'Rollback refused: hr_employee_user_links contains explicit links. Export or preserve these rows before rollback.' using errcode = '55000';
  end if;
end $$;
drop table if exists public.hr_employee_user_links;
commit;
