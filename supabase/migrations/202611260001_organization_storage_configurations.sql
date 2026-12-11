-- Stage 5 foundation only. Review and apply manually after the provider and
-- credential-vault design is approved. This migration does not authorize or
-- contact Google Drive and does not mark any configuration verified.
begin;

create table if not exists public.organization_storage_configurations (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  provider text not null check (provider in ('google_drive', 'siteqube_drive', 'supabase_storage')),
  secret_ref text,
  drive_root_id text,
  drive_destination_ids jsonb not null default '{}'::jsonb check (jsonb_typeof(drive_destination_ids) = 'object'),
  verification_status text not null default 'pending' check (verification_status in ('pending', 'verified', 'failed')),
  verification_error text,
  verified_at timestamptz,
  verified_by uuid,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  oauth_state_hash text,
  oauth_session_hash text,
  oauth_state_expires_at timestamptz,
  oauth_state_used_at timestamptz,
  oauth_actor_user_id uuid,
  constraint organization_storage_google_fields check (
    (provider in ('google_drive', 'siteqube_drive') and drive_root_id is not null and (verification_status <> 'verified' or secret_ref is not null))
    or (provider = 'supabase_storage' and secret_ref is null and drive_root_id is null and drive_destination_ids = '{}'::jsonb)
  )
);

create index if not exists organization_storage_configurations_status_idx
  on public.organization_storage_configurations (verification_status, provider);

alter table public.organization_storage_configurations enable row level security;
revoke all on table public.organization_storage_configurations from anon, authenticated;
grant all on table public.organization_storage_configurations to service_role;

create or replace function public.save_organization_storage_configuration(
  p_organization_id uuid,
  p_provider text,
  p_drive_root_id text,
  p_drive_destination_ids jsonb,
  p_secret_ref text,
  p_actor_user_id uuid
) returns public.organization_storage_configurations
language plpgsql security definer set search_path = public as $$
declare v_row public.organization_storage_configurations;
begin
  if not exists (select 1 from public.organizations where id = p_organization_id and status = 'active') then
    raise exception 'Organization is not active.';
  end if;
  if p_provider not in ('google_drive', 'siteqube_drive', 'supabase_storage') then raise exception 'Unsupported storage provider.'; end if;
  if p_provider in ('google_drive', 'siteqube_drive') and nullif(trim(coalesce(p_drive_root_id, '')), '') is null then
    raise exception 'Google Drive requires a root folder.';
  end if;
  if p_provider = 'siteqube_drive' and nullif(trim(coalesce(p_secret_ref, '')), '') is null then
    raise exception 'SiteQube-managed Drive requires a credential reference.';
  end if;
  if p_provider = 'supabase_storage' and (p_secret_ref is not null or p_drive_root_id is not null or coalesce(p_drive_destination_ids, '{}'::jsonb) <> '{}'::jsonb) then
    raise exception 'Supabase Storage cannot contain Drive configuration.';
  end if;
  insert into public.organization_storage_configurations (organization_id, provider, secret_ref, drive_root_id, drive_destination_ids, verification_status, verification_error, verified_at, verified_by, created_by, updated_by, oauth_state_hash, oauth_session_hash, oauth_state_expires_at, oauth_state_used_at, oauth_actor_user_id)
  values (p_organization_id, p_provider, nullif(trim(p_secret_ref), ''), nullif(trim(p_drive_root_id), ''), coalesce(p_drive_destination_ids, '{}'::jsonb), 'pending', null, null, null, p_actor_user_id, p_actor_user_id, null, null, null, null, null)
  on conflict (organization_id) do update set provider = excluded.provider, secret_ref = excluded.secret_ref, drive_root_id = excluded.drive_root_id, drive_destination_ids = excluded.drive_destination_ids, verification_status = 'pending', verification_error = null, verified_at = null, verified_by = null, updated_at = now(), updated_by = excluded.updated_by, oauth_state_hash = null, oauth_session_hash = null, oauth_state_expires_at = null, oauth_state_used_at = null, oauth_actor_user_id = null
  returning * into v_row;
  return v_row;
end; $$;

create or replace function public.begin_organization_drive_oauth(
  p_organization_id uuid,
  p_actor_user_id uuid,
  p_state_hash text,
  p_session_hash text,
  p_expires_at timestamptz
) returns public.organization_storage_configurations
language plpgsql security definer set search_path = public as $$
declare v_row public.organization_storage_configurations;
begin
  update public.organization_storage_configurations
  set oauth_state_hash = p_state_hash, oauth_session_hash = p_session_hash, oauth_state_expires_at = p_expires_at,
      oauth_state_used_at = null, oauth_actor_user_id = p_actor_user_id, verification_status = 'pending', verification_error = null,
      verified_at = null, verified_by = null, updated_at = now(), updated_by = p_actor_user_id
  where organization_id = p_organization_id and provider = 'google_drive'
  returning * into v_row;
  if v_row.organization_id is null then raise exception 'Google Drive configuration is not selected for this organization.'; end if;
  return v_row;
end; $$;

create or replace function public.consume_organization_drive_oauth_state(p_state_hash text, p_session_hash text)
returns public.organization_storage_configurations
language plpgsql security definer set search_path = public as $$
declare v_row public.organization_storage_configurations;
begin
  update public.organization_storage_configurations
  set oauth_state_used_at = now(), oauth_state_hash = null, oauth_session_hash = null, oauth_state_expires_at = null,
      updated_at = now()
  where oauth_state_hash = p_state_hash and oauth_session_hash = p_session_hash
    and oauth_state_expires_at > now() and oauth_state_used_at is null
  returning * into v_row;
  return v_row;
end; $$;

create or replace function public.revoke_organization_storage_configuration(p_organization_id uuid, p_actor_user_id uuid)
returns public.organization_storage_configurations
language plpgsql security definer set search_path = public as $$
declare v_row public.organization_storage_configurations;
begin
  update public.organization_storage_configurations set secret_ref = null, verification_status = 'failed', verification_error = 'revoked', verified_at = null, verified_by = null, updated_at = now(), updated_by = p_actor_user_id, oauth_state_hash = null, oauth_session_hash = null, oauth_state_expires_at = null, oauth_state_used_at = null, oauth_actor_user_id = null where organization_id = p_organization_id returning * into v_row;
  return v_row;
end; $$;

revoke all on function public.save_organization_storage_configuration(uuid, text, text, jsonb, text, uuid) from public, anon, authenticated;
revoke all on function public.revoke_organization_storage_configuration(uuid, uuid) from public, anon, authenticated;
revoke all on function public.begin_organization_drive_oauth(uuid, uuid, text, text, timestamptz) from public, anon, authenticated;
revoke all on function public.consume_organization_drive_oauth_state(text, text) from public, anon, authenticated;
grant execute on function public.save_organization_storage_configuration(uuid, text, text, jsonb, text, uuid) to service_role;
grant execute on function public.revoke_organization_storage_configuration(uuid, uuid) to service_role;
grant execute on function public.begin_organization_drive_oauth(uuid, uuid, text, text, timestamptz) to service_role;
grant execute on function public.consume_organization_drive_oauth_state(text, text) to service_role;

commit;
