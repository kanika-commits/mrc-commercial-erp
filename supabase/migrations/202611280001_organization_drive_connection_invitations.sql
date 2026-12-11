-- Clone-only forward migration for recipient-driven organization Drive consent.
-- Raw invitation tokens and OAuth credentials never enter application tables.
begin;

create table if not exists public.organization_drive_connection_invitations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  invited_email text not null check (nullif(btrim(invited_email), '') is not null),
  token_hash text not null unique,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'expired', 'revoked')),
  expires_at timestamptz not null,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  accepted_google_email text,
  revoked_at timestamptz,
  oauth_state_hash text unique,
  oauth_session_hash text,
  oauth_state_expires_at timestamptz
);

create index if not exists organization_drive_invitations_org_status_idx
  on public.organization_drive_connection_invitations (organization_id, status, created_at desc);
create index if not exists organization_drive_invitations_email_idx
  on public.organization_drive_connection_invitations (organization_id, lower(invited_email), status);

alter table public.organization_drive_connection_invitations enable row level security;
revoke all on table public.organization_drive_connection_invitations from public, anon, authenticated;
grant all on table public.organization_drive_connection_invitations to service_role;

create or replace function public.create_organization_drive_connection_invitation(
  p_organization_id uuid,
  p_invited_email text,
  p_token_hash text,
  p_expires_at timestamptz,
  p_actor_user_id uuid
) returns public.organization_drive_connection_invitations
language plpgsql security definer set search_path = public, pg_catalog as $$
declare v_row public.organization_drive_connection_invitations;
begin
  if not exists (select 1 from public.organizations where id = p_organization_id and status = 'active') then raise exception 'Organization is not active.'; end if;
  if not exists (
    select 1 from public.user_roles ur join public.roles r on r.id = ur.role_id
    where ur.user_id = p_actor_user_id and ur.organization_id is null
      and r.organization_id is null and r.role_code = 'platform_owner' and r.status = 'active'
  ) then raise exception 'Only an active Platform Owner may create Drive invitations.'; end if;
  if nullif(btrim(p_invited_email), '') is null or nullif(btrim(p_token_hash), '') is null or p_expires_at <= now() then raise exception 'A valid invitation email, token, and expiry are required.'; end if;
  update public.organization_drive_connection_invitations
  set status = 'revoked', revoked_at = now(), oauth_state_hash = null, oauth_session_hash = null, oauth_state_expires_at = null
  where organization_id = p_organization_id and lower(invited_email) = lower(btrim(p_invited_email)) and status = 'pending';
  insert into public.organization_drive_connection_invitations (organization_id, invited_email, token_hash, expires_at, created_by)
  values (p_organization_id, lower(btrim(p_invited_email)), p_token_hash, p_expires_at, p_actor_user_id)
  returning * into v_row;
  return v_row;
end; $$;

create or replace function public.begin_organization_drive_connection_invitation(
  p_token_hash text,
  p_state_hash text,
  p_session_hash text,
  p_expires_at timestamptz
) returns jsonb
language plpgsql security definer set search_path = public, pg_catalog as $$
declare v_row public.organization_drive_connection_invitations; v_name text;
begin
  update public.organization_drive_connection_invitations i
  set oauth_state_hash = p_state_hash, oauth_session_hash = p_session_hash, oauth_state_expires_at = p_expires_at
  where i.token_hash = p_token_hash and i.status = 'pending' and i.expires_at > now()
  returning i.* into v_row;
  if v_row.id is null then raise exception 'Invitation is invalid, expired, revoked, or already accepted.'; end if;
  select name into v_name from public.organizations where id = v_row.organization_id and status = 'active';
  if v_name is null then raise exception 'The invited organization is no longer active.'; end if;
  return jsonb_build_object('id', v_row.id, 'organization_id', v_row.organization_id, 'organization_name', v_name, 'invited_email', v_row.invited_email, 'expires_at', v_row.expires_at);
end; $$;

create or replace function public.read_organization_drive_connection_invitation(p_token_hash text)
returns jsonb
language plpgsql security definer set search_path = public, pg_catalog as $$
declare v_row public.organization_drive_connection_invitations; v_name text;
begin
  select i.* into v_row from public.organization_drive_connection_invitations i where i.token_hash = p_token_hash limit 1;
  if v_row.id is null then return null; end if;
  select name into v_name from public.organizations where id = v_row.organization_id and status = 'active';
  if v_name is null then return null; end if;
  return jsonb_build_object('id', v_row.id, 'organization_id', v_row.organization_id, 'organization_name', v_name, 'invited_email', v_row.invited_email, 'status', case when v_row.status = 'pending' and v_row.expires_at <= now() then 'expired' else v_row.status end, 'expires_at', v_row.expires_at);
end; $$;

create or replace function public.consume_organization_drive_connection_invitation(
  p_state_hash text,
  p_session_hash text
) returns jsonb
language plpgsql security definer set search_path = public, pg_catalog as $$
declare v_row public.organization_drive_connection_invitations; v_name text;
begin
  update public.organization_drive_connection_invitations i
  set oauth_state_hash = null, oauth_session_hash = null, oauth_state_expires_at = null
  where i.oauth_state_hash = p_state_hash and i.oauth_session_hash = p_session_hash
    and i.oauth_state_expires_at > now() and i.status = 'pending' and i.expires_at > now()
  returning i.* into v_row;
  if v_row.id is null then return null; end if;
  select name into v_name from public.organizations where id = v_row.organization_id and status = 'active';
  if v_name is null then raise exception 'The invited organization is no longer active.'; end if;
  return jsonb_build_object('id', v_row.id, 'organization_id', v_row.organization_id, 'organization_name', v_name, 'invited_email', v_row.invited_email, 'expires_at', v_row.expires_at);
end; $$;

create or replace function public.revoke_organization_drive_connection_invitation(p_invitation_id uuid, p_actor_user_id uuid)
returns void language plpgsql security definer set search_path = public, pg_catalog as $$
begin
  if not exists (select 1 from public.user_roles ur join public.roles r on r.id = ur.role_id where ur.user_id = p_actor_user_id and ur.organization_id is null and r.organization_id is null and r.role_code = 'platform_owner' and r.status = 'active') then raise exception 'Only an active Platform Owner may revoke Drive invitations.'; end if;
  update public.organization_drive_connection_invitations set status = 'revoked', revoked_at = now(), oauth_state_hash = null, oauth_session_hash = null, oauth_state_expires_at = null where id = p_invitation_id and status = 'pending';
end; $$;

create or replace function public.accept_organization_drive_connection_invitation(p_invitation_id uuid, p_google_email text)
returns void language plpgsql security definer set search_path = public, pg_catalog as $$
begin
  update public.organization_drive_connection_invitations
  set status = 'accepted', accepted_at = now(), accepted_google_email = lower(btrim(p_google_email))
  where id = p_invitation_id and status = 'pending' and expires_at > now() and lower(invited_email) = lower(btrim(p_google_email));
  if not found then raise exception 'Invitation email or status could not be verified.'; end if;
end; $$;

revoke all on function public.create_organization_drive_connection_invitation(uuid, text, text, timestamptz, uuid) from public, anon, authenticated;
revoke all on function public.begin_organization_drive_connection_invitation(text, text, text, timestamptz) from public, anon, authenticated;
revoke all on function public.read_organization_drive_connection_invitation(text) from public, anon, authenticated;
revoke all on function public.consume_organization_drive_connection_invitation(text, text) from public, anon, authenticated;
revoke all on function public.revoke_organization_drive_connection_invitation(uuid, uuid) from public, anon, authenticated;
revoke all on function public.accept_organization_drive_connection_invitation(uuid, text) from public, anon, authenticated;
grant execute on function public.create_organization_drive_connection_invitation(uuid, text, text, timestamptz, uuid) to service_role;
grant execute on function public.begin_organization_drive_connection_invitation(text, text, text, timestamptz) to service_role;
grant execute on function public.read_organization_drive_connection_invitation(text) to service_role;
grant execute on function public.consume_organization_drive_connection_invitation(text, text) to service_role;
grant execute on function public.revoke_organization_drive_connection_invitation(uuid, uuid) to service_role;
grant execute on function public.accept_organization_drive_connection_invitation(uuid, text) to service_role;

commit;
