-- Corrective migration for already-applied 202611280001.
-- Claims invitations atomically before OAuth and permits safe recovery.
BEGIN;

ALTER TABLE public.organization_drive_connection_invitations
  DROP CONSTRAINT IF EXISTS organization_drive_connection_invitations_status_check;

ALTER TABLE public.organization_drive_connection_invitations
  ADD CONSTRAINT organization_drive_connection_invitations_status_check
  CHECK (status IN ('pending', 'processing', 'accepted', 'expired', 'revoked'));

-- Migration 4 used tenant columns on the global role tables. Replace those
-- predicates with the same global Platform Owner rule used by the app.
CREATE OR REPLACE FUNCTION public.create_organization_drive_connection_invitation(
  p_organization_id uuid, p_invited_email text, p_token_hash text,
  p_expires_at timestamptz, p_actor_user_id uuid
) RETURNS public.organization_drive_connection_invitations
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
DECLARE v_row public.organization_drive_connection_invitations;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.organizations WHERE id = p_organization_id AND status = 'active') THEN
    RAISE EXCEPTION 'Organization is not active.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.user_roles ur JOIN public.roles r ON r.id = ur.role_id
    WHERE ur.user_id = p_actor_user_id AND r.role_code = 'platform_owner' AND r.status = 'active'
  ) THEN RAISE EXCEPTION 'Only an active Platform Owner may create Drive invitations.'; END IF;
  IF nullif(btrim(p_invited_email), '') IS NULL OR nullif(btrim(p_token_hash), '') IS NULL OR p_expires_at <= now() THEN
    RAISE EXCEPTION 'A valid invitation email, token, and expiry are required.';
  END IF;
  UPDATE public.organization_drive_connection_invitations
  SET status = 'revoked', revoked_at = now(), oauth_state_hash = null,
      oauth_session_hash = null, oauth_state_expires_at = null
  WHERE organization_id = p_organization_id AND lower(invited_email) = lower(btrim(p_invited_email)) AND status IN ('pending', 'processing');
  INSERT INTO public.organization_drive_connection_invitations (organization_id, invited_email, token_hash, expires_at, created_by)
  VALUES (p_organization_id, lower(btrim(p_invited_email)), p_token_hash, p_expires_at, p_actor_user_id)
  RETURNING * INTO v_row;
  RETURN v_row;
END; $$;

CREATE OR REPLACE FUNCTION public.revoke_organization_drive_connection_invitation(p_invitation_id uuid, p_actor_user_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.user_roles ur JOIN public.roles r ON r.id = ur.role_id
    WHERE ur.user_id = p_actor_user_id AND r.role_code = 'platform_owner' AND r.status = 'active'
  ) THEN RAISE EXCEPTION 'Only an active Platform Owner may revoke Drive invitations.'; END IF;
  UPDATE public.organization_drive_connection_invitations
  SET status = 'revoked', revoked_at = now(), oauth_state_hash = null,
      oauth_session_hash = null, oauth_state_expires_at = null
  WHERE id = p_invitation_id AND status IN ('pending', 'processing');
END; $$;

CREATE OR REPLACE FUNCTION public.consume_organization_drive_connection_invitation(p_state_hash text, p_session_hash text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
DECLARE v_row public.organization_drive_connection_invitations; v_name text;
BEGIN
  UPDATE public.organization_drive_connection_invitations i
  SET oauth_state_hash = null, oauth_state_expires_at = null
  WHERE i.oauth_state_hash = p_state_hash AND i.oauth_session_hash = p_session_hash
    AND i.oauth_state_expires_at > now() AND i.status = 'processing' AND i.expires_at > now()
  RETURNING i.* INTO v_row;
  IF v_row.id IS NULL THEN RETURN null; END IF;
  SELECT name INTO v_name FROM public.organizations WHERE id = v_row.organization_id AND status = 'active';
  IF v_name IS NULL THEN RAISE EXCEPTION 'The invited organization is no longer active.'; END IF;
  RETURN jsonb_build_object('id', v_row.id, 'organization_id', v_row.organization_id,
    'organization_name', v_name, 'invited_email', v_row.invited_email, 'expires_at', v_row.expires_at);
END; $$;

CREATE OR REPLACE FUNCTION public.begin_organization_drive_connection_invitation(
  p_token_hash text,
  p_state_hash text,
  p_session_hash text,
  p_expires_at timestamptz
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
DECLARE v_row public.organization_drive_connection_invitations; v_name text;
BEGIN
  UPDATE public.organization_drive_connection_invitations i
  SET status = 'processing', oauth_state_hash = p_state_hash,
      oauth_session_hash = p_session_hash, oauth_state_expires_at = p_expires_at
  WHERE i.token_hash = p_token_hash
    AND i.status = 'pending'
    AND i.expires_at > now()
  RETURNING i.* INTO v_row;

  IF v_row.id IS NULL THEN
    RAISE EXCEPTION 'Invitation is invalid, expired, revoked, already processing, or already accepted.';
  END IF;

  SELECT name INTO v_name
  FROM public.organizations
  WHERE id = v_row.organization_id AND status = 'active';

  IF v_name IS NULL THEN
    RAISE EXCEPTION 'The invited organization is no longer active.';
  END IF;

  RETURN jsonb_build_object(
    'id', v_row.id,
    'organization_id', v_row.organization_id,
    'organization_name', v_name,
    'invited_email', v_row.invited_email,
    'expires_at', v_row.expires_at
  );
END;
$$;

REVOKE ALL ON FUNCTION
  public.begin_organization_drive_connection_invitation(text, text, text, timestamptz)
FROM public, anon, authenticated;

GRANT EXECUTE ON FUNCTION
  public.begin_organization_drive_connection_invitation(text, text, text, timestamptz)
TO service_role;

REVOKE ALL ON FUNCTION public.create_organization_drive_connection_invitation(uuid, text, text, timestamptz, uuid) FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.revoke_organization_drive_connection_invitation(uuid, uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_organization_drive_connection_invitation(uuid, text, text, timestamptz, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.revoke_organization_drive_connection_invitation(uuid, uuid) TO service_role;
REVOKE ALL ON FUNCTION public.consume_organization_drive_connection_invitation(text, text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_organization_drive_connection_invitation(text, text) TO service_role;

COMMIT;
