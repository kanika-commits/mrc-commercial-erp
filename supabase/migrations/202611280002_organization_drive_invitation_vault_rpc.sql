-- Allows a verified, single-use invitation callback to store its credential in Vault.
-- The invitation email match and active organization are the authorization boundary.
begin;

create or replace function public.store_organization_google_oauth_credential_for_invitation(
  p_invitation_id uuid,
  p_google_email text,
  p_credential jsonb
) returns text
language plpgsql security definer set search_path = public, vault, pg_catalog, pg_temp as $$
declare v_org uuid; v_existing text; v_secret uuid; v_payload text; v_secret_name text;
begin
  select organization_id into v_org
  from public.organization_drive_connection_invitations
  where id = p_invitation_id and status = 'pending' and expires_at > now() and lower(invited_email) = lower(btrim(p_google_email))
  for update;
  if v_org is null or not exists (select 1 from public.organizations where id = v_org and status = 'active') then raise exception 'Invitation is not authorized for an active organization.'; end if;
  if p_credential is null or p_credential->>'accessToken' is null or p_credential->>'refreshToken' is null then raise exception 'A complete OAuth credential is required.'; end if;
  select secret_ref into v_existing from public.organization_storage_configurations where organization_id = v_org and provider = 'google_drive' for update;
  v_payload := p_credential::text;
  if v_existing is not null then
    v_secret := v_existing::uuid;
    perform vault.update_secret(v_secret, v_payload, null, null);
  else
    v_secret_name := 'siteqube/google/' || v_org::text || '/' || gen_random_uuid()::text;
    v_secret := vault.create_secret(v_payload, v_secret_name, 'Organization-bound Google OAuth credential');
  end if;
  return v_secret::text;
exception when invalid_text_representation then
  raise exception 'The stored organization secret reference is invalid.';
end; $$;

revoke all on function public.store_organization_google_oauth_credential_for_invitation(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.store_organization_google_oauth_credential_for_invitation(uuid, text, jsonb) to service_role;

commit;
