-- Source-only Vault integration. Apply only after verifying the isolated clone
-- project has Supabase Vault enabled and the operator has approved this path.
begin;

do $$
begin
  if to_regnamespace('vault') is null then
    raise exception 'Supabase Vault is not enabled in this project; do not apply this migration';
  end if;
end $$;

create or replace function public.store_organization_google_oauth_credential(
  p_organization_id uuid,
  p_actor_user_id uuid,
  p_credential jsonb
) returns text
language plpgsql security definer set search_path = public, vault, pg_temp as $$
declare
  v_existing text;
  v_secret_id uuid;
  v_payload text;
  v_secret_name text;
begin
  if not exists (select 1 from public.organizations where id = p_organization_id and status = 'active') then raise exception 'Organization is not active.'; end if;
  if not exists (select 1 from public.user_roles ur join public.roles r on r.id = ur.role_id where ur.user_id = p_actor_user_id and r.role_code = 'platform_owner' and r.status = 'active') then raise exception 'Only an active Platform Owner may store organization Drive credentials.'; end if;
  if p_actor_user_id is null or p_credential is null or p_credential->>'accessToken' is null or p_credential->>'refreshToken' is null then raise exception 'A complete OAuth credential is required.'; end if;
  select secret_ref into v_existing from public.organization_storage_configurations where organization_id = p_organization_id and provider = 'google_drive' for update;
  v_payload := p_credential::text;
  if v_existing is not null then
    v_secret_id := v_existing::uuid;
    perform vault.update_secret(v_secret_id, v_payload, null, null);
  else
    v_secret_name := 'siteqube/google/' || p_organization_id::text || '/' || gen_random_uuid()::text;
    v_secret_id := vault.create_secret(v_payload, v_secret_name, 'Organization-bound Google OAuth credential');
  end if;
  return v_secret_id::text;
exception when invalid_text_representation then
  raise exception 'The stored organization secret reference is invalid.';
end; $$;

create or replace function public.load_organization_google_oauth_credential(p_organization_id uuid, p_secret_ref text)
returns jsonb
language plpgsql security definer set search_path = public, vault, pg_temp as $$
declare v_secret uuid; v_value text;
begin
  if not exists (select 1 from public.organization_storage_configurations where organization_id = p_organization_id and provider = 'google_drive' and secret_ref = p_secret_ref) then raise exception 'Organization OAuth credential is outside the authorized organization.'; end if;
  v_secret := p_secret_ref::uuid;
  select decrypted_secret into v_value from vault.decrypted_secrets where id = v_secret;
  if v_value is null then raise exception 'Organization OAuth credential is unavailable.'; end if;
  return v_value::jsonb;
exception when invalid_text_representation then
  raise exception 'The organization secret reference is invalid.';
end; $$;

create or replace function public.update_organization_google_oauth_credential(p_organization_id uuid, p_secret_ref text, p_credential jsonb)
returns void
language plpgsql security definer set search_path = public, vault, pg_temp as $$
begin
  if not exists (select 1 from public.organization_storage_configurations where organization_id = p_organization_id and provider = 'google_drive' and secret_ref = p_secret_ref) then raise exception 'Organization OAuth credential is outside the authorized organization.'; end if;
  if p_credential is null or p_credential->>'accessToken' is null or p_credential->>'refreshToken' is null then raise exception 'A complete OAuth credential is required.'; end if;
  perform vault.update_secret(p_secret_ref::uuid, p_credential::text, null, null);
exception when invalid_text_representation then
  raise exception 'The organization secret reference is invalid.';
end; $$;

create or replace function public.revoke_organization_google_oauth_credential(p_organization_id uuid, p_secret_ref text)
returns void
language plpgsql security definer set search_path = public, vault, pg_temp as $$
begin
  if not exists (select 1 from public.organization_storage_configurations where organization_id = p_organization_id and provider = 'google_drive' and secret_ref = p_secret_ref) then raise exception 'Organization OAuth credential is outside the authorized organization.'; end if;
  delete from vault.secrets where id = p_secret_ref::uuid;
exception when invalid_text_representation then
  raise exception 'The organization secret reference is invalid.';
end; $$;

revoke all on function public.store_organization_google_oauth_credential(uuid, uuid, jsonb) from public, anon, authenticated;
revoke all on function public.load_organization_google_oauth_credential(uuid, text) from public, anon, authenticated;
revoke all on function public.update_organization_google_oauth_credential(uuid, text, jsonb) from public, anon, authenticated;
revoke all on function public.revoke_organization_google_oauth_credential(uuid, text) from public, anon, authenticated;
grant execute on function public.store_organization_google_oauth_credential(uuid, uuid, jsonb) to service_role;
grant execute on function public.load_organization_google_oauth_credential(uuid, text) to service_role;
grant execute on function public.update_organization_google_oauth_credential(uuid, text, jsonb) to service_role;
grant execute on function public.revoke_organization_google_oauth_credential(uuid, text) to service_role;

commit;
