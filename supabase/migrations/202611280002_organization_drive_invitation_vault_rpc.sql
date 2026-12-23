-- Allows a verified, single-use invitation callback to store its credential in Vault.
-- The invitation email match and active organization are the authorization boundary.
begin;

create table if not exists public.organization_drive_invitation_secret_attempts (
  invitation_id uuid not null references public.organization_drive_connection_invitations(id) on delete cascade,
  attempt_hash text not null,
  secret_ref text not null,
  created_at timestamptz not null default now(),
  cleaned_at timestamptz,
  primary key (invitation_id, attempt_hash),
  unique (secret_ref)
);

alter table public.organization_drive_invitation_secret_attempts enable row level security;

revoke all on table public.organization_drive_invitation_secret_attempts from PUBLIC, anon, authenticated;
grant all on table public.organization_drive_invitation_secret_attempts to service_role;

create or replace function public.store_organization_google_oauth_credential_for_invitation(
  p_invitation_id uuid,
  p_google_email text,
  p_credential jsonb,
  p_attempt_hash text
) returns text
language plpgsql security definer set search_path = public, vault, pg_catalog, pg_temp as $$
declare v_org uuid; v_existing text; v_secret uuid; v_payload text; v_secret_name text; v_attempt_secret text; v_attempt_cleaned_at timestamptz;
begin
  select organization_id into v_org
  from public.organization_drive_connection_invitations
  where id = p_invitation_id and status = 'processing' and expires_at > now() and lower(invited_email) = lower(btrim(p_google_email))
    and oauth_session_hash = p_attempt_hash
  for update;
  if v_org is null or not exists (select 1 from public.organizations where id = v_org and status = 'active') then raise exception 'Invitation is not authorized for an active organization.'; end if;
  if p_credential is null or p_credential->>'accessToken' is null or p_credential->>'refreshToken' is null then raise exception 'A complete OAuth credential is required.'; end if;
  select secret_ref into v_existing
  from public.organization_storage_configurations
  where organization_id = v_org and provider = 'google_drive'
  for update;
  if v_existing is not null then
    raise exception 'The organization already has a Drive credential; refusing to overwrite it.';
  end if;
  select secret_ref, cleaned_at into v_attempt_secret, v_attempt_cleaned_at
  from public.organization_drive_invitation_secret_attempts
  where invitation_id = p_invitation_id and attempt_hash = p_attempt_hash
  for update;
  if v_attempt_secret is not null and v_attempt_cleaned_at is null then
    raise exception 'This invitation attempt already has a Vault credential.';
  end if;
  v_payload := p_credential::text;
  v_secret_name := 'siteqube/google/' || v_org::text || '/' || gen_random_uuid()::text;
  v_secret := vault.create_secret(v_payload, v_secret_name, 'Organization-bound Google OAuth credential');
  insert into public.organization_drive_invitation_secret_attempts (invitation_id, attempt_hash, secret_ref)
  values (p_invitation_id, p_attempt_hash, v_secret::text)
  on conflict (invitation_id, attempt_hash) do update set secret_ref = excluded.secret_ref, cleaned_at = null;
  return v_secret::text;
exception when invalid_text_representation then
  raise exception 'The stored organization secret reference is invalid.';
end; $$;

create or replace function public.complete_organization_drive_connection_invitation(
  p_invitation_id uuid, p_attempt_hash text, p_google_email text,
  p_secret_ref text, p_root_id text, p_destination_ids jsonb, p_actor_user_id uuid
 ) returns void language plpgsql security definer set search_path = public, pg_catalog as $$
declare v_org uuid; v_ledger_secret text; v_ledger_cleaned_at timestamptz;
begin
  select organization_id into v_org
  from public.organization_drive_connection_invitations
  where id = p_invitation_id and status = 'processing'
    and oauth_session_hash = p_attempt_hash
  for update;
  if v_org is null then raise exception 'The invitation attempt is stale.'; end if;
  perform 1 from public.organization_storage_configurations
  where organization_id = v_org and provider = 'google_drive'
  for update;
  select secret_ref, cleaned_at into v_ledger_secret, v_ledger_cleaned_at
  from public.organization_drive_invitation_secret_attempts
  where invitation_id = p_invitation_id and attempt_hash = p_attempt_hash
  for update;
  if v_ledger_cleaned_at is not null or v_ledger_secret is distinct from p_secret_ref then
    raise exception 'The Vault secret does not belong to this invitation attempt.';
  end if;
  update public.organization_storage_configurations
  set secret_ref = p_secret_ref, drive_root_id = p_root_id,
      drive_destination_ids = p_destination_ids, verification_status = 'verified',
      verification_error = null, verified_at = now(), verified_by = p_actor_user_id,
      updated_at = now(), updated_by = p_actor_user_id
  where organization_id = (select organization_id from public.organization_drive_connection_invitations
                           where id = p_invitation_id and status = 'processing'
                             and oauth_session_hash = p_attempt_hash)
    and provider = 'google_drive' and verification_status = 'pending';
  if not found then raise exception 'The invitation attempt or pending Drive configuration is stale.'; end if;
  update public.organization_drive_connection_invitations
  set status = 'accepted', accepted_at = now(), accepted_google_email = lower(btrim(p_google_email)),
      oauth_state_hash = null, oauth_session_hash = null, oauth_state_expires_at = null
  where id = p_invitation_id and status = 'processing' and oauth_session_hash = p_attempt_hash
    and expires_at > now() and lower(invited_email) = lower(btrim(p_google_email));
  if not found then raise exception 'Invitation could not be finalized for this OAuth attempt.'; end if;
  delete from public.organization_drive_invitation_secret_attempts
  where invitation_id = p_invitation_id and attempt_hash = p_attempt_hash and secret_ref = p_secret_ref;
end; $$;

create or replace function public.finalize_organization_drive_connection_invitation(p_invitation_id uuid, p_google_email text, p_attempt_hash text)
returns void language plpgsql security definer set search_path = public, pg_catalog as $$
begin
  update public.organization_drive_connection_invitations
  set status = 'accepted', accepted_at = now(), accepted_google_email = lower(btrim(p_google_email)),
      oauth_state_hash = null, oauth_session_hash = null, oauth_state_expires_at = null
  where id = p_invitation_id and status = 'processing' and expires_at > now()
    and lower(invited_email) = lower(btrim(p_google_email))
    and oauth_session_hash = p_attempt_hash;
  if not found then raise exception 'Invitation could not be finalized.'; end if;
end; $$;

create or replace function public.recover_organization_drive_connection_invitation(p_invitation_id uuid, p_attempt_hash text)
returns void
language plpgsql security definer set search_path = public, pg_catalog as $$
begin
  update public.organization_drive_connection_invitations
  set status = 'pending', accepted_at = null, accepted_google_email = null,
      oauth_state_hash = null, oauth_session_hash = null, oauth_state_expires_at = null
  where id = p_invitation_id and status = 'processing' and oauth_session_hash = p_attempt_hash;
end; $$;

create or replace function public.recover_organization_drive_connection_invitation_attempt(p_attempt_hash text, p_state_hash text)
returns void language plpgsql security definer set search_path = public, pg_catalog as $$
begin
  update public.organization_drive_connection_invitations
  set status = 'pending', oauth_state_hash = null, oauth_session_hash = null, oauth_state_expires_at = null
  where status = 'processing' and oauth_session_hash = p_attempt_hash
    and oauth_state_hash = p_state_hash;
end; $$;

create or replace function public.cleanup_unlinked_organization_drive_secret(p_invitation_id uuid, p_attempt_hash text, p_secret_ref text)
returns void language plpgsql security definer set search_path = public, vault, pg_catalog as $$
declare v_org uuid; v_status text; v_secret uuid; v_ledger_secret text;
begin
  if nullif(btrim(p_secret_ref), '') is null then return; end if;
  begin v_secret := p_secret_ref::uuid; exception when invalid_text_representation then return; end;
  select organization_id, status into v_org, v_status
  from public.organization_drive_connection_invitations
  where id = p_invitation_id and oauth_session_hash = p_attempt_hash
  for update;
  if v_org is null or v_status <> 'processing' then return; end if;

  perform 1 from public.organization_storage_configurations
  where organization_id = v_org and provider = 'google_drive'
  for update;
  if exists (select 1 from public.organization_storage_configurations where secret_ref = p_secret_ref) then return; end if;
  select secret_ref into v_ledger_secret
  from public.organization_drive_invitation_secret_attempts
  where invitation_id = p_invitation_id and attempt_hash = p_attempt_hash
    and cleaned_at is null
  for update;
  if v_ledger_secret is distinct from p_secret_ref then return; end if;
  delete from vault.secrets where id = v_secret;
  update public.organization_drive_invitation_secret_attempts
  set cleaned_at = now()
  where invitation_id = p_invitation_id and attempt_hash = p_attempt_hash and secret_ref = p_secret_ref;
end; $$;

revoke all on function public.store_organization_google_oauth_credential_for_invitation(uuid, text, jsonb, text) from public, anon, authenticated;
revoke all on function public.recover_organization_drive_connection_invitation(uuid, text) from public, anon, authenticated;
revoke all on function public.complete_organization_drive_connection_invitation(uuid, text, text, text, text, jsonb, uuid) from public, anon, authenticated;
revoke all on function public.recover_organization_drive_connection_invitation_attempt(text, text) from public, anon, authenticated;
revoke all on function public.cleanup_unlinked_organization_drive_secret(uuid, text, text) from public, anon, authenticated;
revoke all on function public.finalize_organization_drive_connection_invitation(uuid, text, text) from public, anon, authenticated;
grant execute on function public.store_organization_google_oauth_credential_for_invitation(uuid, text, jsonb, text) to service_role;
grant execute on function public.recover_organization_drive_connection_invitation(uuid, text) to service_role;
grant execute on function public.complete_organization_drive_connection_invitation(uuid, text, text, text, text, jsonb, uuid) to service_role;
grant execute on function public.recover_organization_drive_connection_invitation_attempt(text, text) to service_role;
grant execute on function public.cleanup_unlinked_organization_drive_secret(uuid, text, text) to service_role;
grant execute on function public.finalize_organization_drive_connection_invitation(uuid, text, text) to service_role;

commit;
