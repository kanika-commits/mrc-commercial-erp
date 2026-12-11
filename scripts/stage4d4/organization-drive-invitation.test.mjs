import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { createDriveInvitationToken, hashDriveInvitationToken, invitationExpiry, invitationSessionCookie } from "../../lib/organizationDriveInvitation.ts";

const migration = fs.readFileSync(new URL("../../supabase/migrations/202611280001_organization_drive_connection_invitations.sql", import.meta.url), "utf8");
const vaultMigration = fs.readFileSync(new URL("../../supabase/migrations/202611280002_organization_drive_invitation_vault_rpc.sql", import.meta.url), "utf8");
const callback = fs.readFileSync(new URL("../../app/api/admin/organization-storage/oauth/callback/route.ts", import.meta.url), "utf8");
const email = fs.readFileSync(new URL("../../lib/serverInvitationEmail.ts", import.meta.url), "utf8");

describe("organization Drive invitation boundary", () => {
  it("hashes random tokens and never stores the raw token in the migration", () => {
    const first = createDriveInvitationToken(); const second = createDriveInvitationToken();
    expect(first).not.toBe(second);
    expect(hashDriveInvitationToken(first)).not.toBe(first);
    expect(migration).toContain("token_hash text not null unique");
    expect(migration).not.toContain("token text");
  });

  it("uses expiring, single-use state and service-role-only RPCs", () => {
    expect(new Date(invitationExpiry(Date.now())).getTime()).toBeGreaterThan(Date.now());
    expect(invitationSessionCookie("synthetic-session")).toContain("HttpOnly");
    expect(invitationSessionCookie("synthetic-session")).toContain("SameSite=Lax");
    expect(migration).toContain("status in ('pending', 'accepted', 'expired', 'revoked')");
    expect(migration).toMatch(/revoke all on function public\.begin_organization_drive_connection_invitation[\s\S]*grant execute on function public\.begin_organization_drive_connection_invitation[\s\S]*to service_role/);
    expect(migration).toMatch(/revoke all on table public\.organization_drive_connection_invitations from public, anon, authenticated/);
  });

  it("binds acceptance to the invited email, active organization, and invitation state", () => {
    expect(migration).toContain("lower(invited_email) = lower(btrim(p_google_email))");
    expect(migration).toContain("i.status = 'pending'");
    expect(migration).toContain("i.expires_at > now()");
    expect(callback).toContain("getAuthorizedIdentity");
    expect(callback).toContain("does not match this invitation");
    expect(callback).toContain("consume_organization_drive_connection_invitation");
  });

  it("keeps Vault access server-side and requires server-side SMTP delivery", () => {
    expect(vaultMigration).toContain("security definer set search_path = public, vault");
    expect(vaultMigration).toMatch(/revoke all on function public\.store_organization_google_oauth_credential_for_invitation/);
    expect(vaultMigration).toMatch(/grant execute on function public\.store_organization_google_oauth_credential_for_invitation[\s\S]*to service_role/);
    expect(email).toContain("SMTP_HOST");
    expect(email).toContain("SMTP_PASSWORD");
    expect(email).toContain("The Drive invitation email could not be delivered.");
  });
});
