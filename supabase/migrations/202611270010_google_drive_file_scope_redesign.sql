-- Source-only forward migration. Apply after
-- 202611260001_organization_storage_configurations.sql and
-- 202611270009_organization_google_vault_rpc.sql.
-- Google roots and destinations are created by the server after OAuth; callers
-- may only create a pending connection, never select an existing Drive folder.
begin;

alter table public.organization_storage_configurations
  drop constraint if exists organization_storage_google_fields;

alter table public.organization_storage_configurations
  add constraint organization_storage_google_fields check (
    (provider = 'google_drive' and (
      (verification_status = 'pending' and secret_ref is null and drive_root_id is null and drive_destination_ids = '{}'::jsonb)
      or (verification_status = 'verified' and secret_ref is not null and drive_root_id is not null)
      or (verification_status = 'failed' and secret_ref is null)
    ))
    or (provider = 'siteqube_drive' and drive_root_id is not null and (verification_status <> 'verified' or secret_ref is not null))
    or (provider = 'supabase_storage' and secret_ref is null and drive_root_id is null and drive_destination_ids = '{}'::jsonb)
  );

create or replace function public.save_organization_storage_configuration(
  p_organization_id uuid,
  p_provider text,
  p_drive_root_id text,
  p_drive_destination_ids jsonb,
  p_secret_ref text,
  p_actor_user_id uuid
) returns public.organization_storage_configurations
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_row public.organization_storage_configurations;
begin
  if not exists (select 1 from public.organizations where id = p_organization_id and status = 'active') then
    raise exception 'Organization is not active.';
  end if;
  if p_provider not in ('google_drive', 'siteqube_drive', 'supabase_storage') then raise exception 'Unsupported storage provider.'; end if;
  if p_provider = 'google_drive' and (nullif(trim(coalesce(p_drive_root_id, '')), '') is not null or coalesce(p_drive_destination_ids, '{}'::jsonb) <> '{}'::jsonb or nullif(trim(coalesce(p_secret_ref, '')), '') is not null) then
    raise exception 'Google Drive folders and credentials are created server-side after OAuth consent.';
  end if;
  if p_provider = 'siteqube_drive' and nullif(trim(coalesce(p_drive_root_id, '')), '') is null then
    raise exception 'SiteQube-managed Drive requires a root folder.';
  end if;
  if p_provider = 'siteqube_drive' and nullif(trim(coalesce(p_secret_ref, '')), '') is null then
    raise exception 'SiteQube-managed Drive requires a credential reference.';
  end if;
  if p_provider = 'supabase_storage' and (p_secret_ref is not null or p_drive_root_id is not null or coalesce(p_drive_destination_ids, '{}'::jsonb) <> '{}'::jsonb) then
    raise exception 'Supabase Storage cannot contain Drive configuration.';
  end if;
  insert into public.organization_storage_configurations (organization_id, provider, secret_ref, drive_root_id, drive_destination_ids, verification_status, verification_error, verified_at, verified_by, created_by, updated_by, oauth_state_hash, oauth_session_hash, oauth_state_expires_at, oauth_state_used_at, oauth_actor_user_id)
  values (p_organization_id, p_provider, case when p_provider = 'siteqube_drive' then nullif(trim(p_secret_ref), '') else null end, case when p_provider = 'siteqube_drive' then nullif(trim(p_drive_root_id), '') else null end, case when p_provider = 'siteqube_drive' then coalesce(p_drive_destination_ids, '{}'::jsonb) else '{}'::jsonb end, 'pending', null, null, null, p_actor_user_id, p_actor_user_id, null, null, null, null, null)
  on conflict (organization_id) do update set provider = excluded.provider, secret_ref = excluded.secret_ref, drive_root_id = excluded.drive_root_id, drive_destination_ids = excluded.drive_destination_ids, verification_status = 'pending', verification_error = null, verified_at = null, verified_by = null, updated_at = now(), updated_by = excluded.updated_by, oauth_state_hash = null, oauth_session_hash = null, oauth_state_expires_at = null, oauth_state_used_at = null, oauth_actor_user_id = null
  returning * into v_row;
  return v_row;
end; $$;

revoke all on function public.save_organization_storage_configuration(uuid, text, text, jsonb, text, uuid) from public, anon, authenticated;
grant execute on function public.save_organization_storage_configuration(uuid, text, text, jsonb, text, uuid) to service_role;

commit;
