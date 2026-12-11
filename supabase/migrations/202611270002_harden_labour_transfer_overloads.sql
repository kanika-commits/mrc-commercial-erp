-- Close execution of the legacy transfer overload without dropping it.
-- The old signature remains only for compatibility with the legacy Labour
-- Import source path; the current tenant route uses the scoped overload.
begin;

alter function public.transfer_labour_deployment(
  uuid, uuid, uuid, uuid, uuid, uuid,
  text, text, text, numeric, date, date, text, uuid, text, text
) set search_path = public, pg_temp;

revoke all on function public.transfer_labour_deployment(
  uuid, uuid, uuid, uuid, uuid, uuid,
  text, text, text, numeric, date, date, text, uuid, text, text
) from public, anon, authenticated;
grant execute on function public.transfer_labour_deployment(
  uuid, uuid, uuid, uuid, uuid, uuid,
  text, text, text, numeric, date, date, text, uuid, text, text
) to service_role;

-- Reassert the same boundary for the current overload and harden its
-- SECURITY DEFINER search_path even if an earlier migration used only public.
alter function public.transfer_labour_deployment(
  uuid, uuid, uuid, uuid, uuid, uuid, uuid,
  text, text, text, text, numeric, date, date, text, uuid, text, text
) set search_path = public, pg_temp;

revoke all on function public.transfer_labour_deployment(
  uuid, uuid, uuid, uuid, uuid, uuid, uuid,
  text, text, text, text, numeric, date, date, text, uuid, text, text
) from public, anon, authenticated;
grant execute on function public.transfer_labour_deployment(
  uuid, uuid, uuid, uuid, uuid, uuid, uuid,
  text, text, text, text, numeric, date, date, text, uuid, text, text
) to service_role;

commit;
