import { NextResponse } from "next/server";
import { recordAuditEvent } from "@/lib/auditEvent";
import { platformAdminClient, requirePlatformOwner } from "@/lib/serverPlatform";
import { loadOrganizationStorageConfig, revokeOrganizationStorageSecret, saveOrganizationStorageConfig } from "@/lib/platformOrganizationStorage";

function organizationId(value: unknown) { return String(value || "").trim(); }

function integrationReadiness() {
  const oauthConfigured = Boolean(process.env.GOOGLE_DRIVE_OAUTH_CLIENT_ID?.trim() && process.env.GOOGLE_DRIVE_OAUTH_REDIRECT_URI?.trim());
  const vaultEnabled = process.env.SUPABASE_VAULT_RPC_ENABLED === "true";
  const serverCredentialsConfigured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim());
  return { oauthConfigured, vaultEnabled, serverCredentialsConfigured, integrationAvailable: oauthConfigured && vaultEnabled && serverCredentialsConfigured };
}

function isMissingStorageTable(error: any) {
  const message = String(error?.message || "");
  return error?.code === "42P01" || /organization_storage_configurations.*(does not exist|schema cache)/i.test(message);
}

function publicConfig(config: any, id: string) {
  if (!config) return { organizationId: id, configured: false, verificationStatus: null };
  return {
    organizationId: id,
    configured: true,
    provider: config.provider,
    driveRootId: config.drive_root_id,
    driveDestinationIds: config.drive_destination_ids || {},
    credentialConfigured: Boolean(config.secret_ref),
    verificationStatus: config.verification_status,
    verificationError: config.verification_error || null,
    verifiedAt: config.verified_at || null,
    updatedAt: config.updated_at || null,
  };
}

async function selectedOrganization(admin: any, value: unknown) {
  const id = organizationId(value);
  if (!id) return { response: NextResponse.json({ error: "An organization_id is required." }, { status: 400 }) };
  const result = await admin.from("organizations").select("id,name,status").eq("id", id).eq("status", "active").maybeSingle();
  if (result.error) throw result.error;
  if (!result.data) return { response: NextResponse.json({ error: "The selected organization is not active." }, { status: 404 }) };
  return { organization: result.data };
}

export async function GET(request: Request) {
  try {
    const access = await requirePlatformOwner(request); if ("response" in access) return access.response;
    const admin = platformAdminClient(); const requestedId = new URL(request.url).searchParams.get("organization_id");
    if (!requestedId) {
      const result = await admin.from("organizations").select("id,name,status").eq("status", "active").order("name", { ascending: true });
      if (result.error) throw result.error;
      const configs = await admin.from("organization_storage_configurations").select("organization_id,provider,drive_root_id,drive_destination_ids,secret_ref,verification_status,verification_error,verified_at,updated_at");
      if (configs.error && !isMissingStorageTable(configs.error)) throw configs.error;
      const configByOrganization = new Map((configs.data || []).map((config: any) => [config.organization_id, config]));
      return NextResponse.json({ readiness: { ...integrationReadiness(), storageSchemaAvailable: !configs.error }, organizations: (result.data || []).map((organization: any) => ({ id: organization.id, name: organization.name, status: organization.status, storage: publicConfig(configByOrganization.get(organization.id) || null, organization.id) })) });
    }
    const selected = await selectedOrganization(admin, requestedId);
    if ("response" in selected) return selected.response;
    return NextResponse.json({ ...publicConfig(await loadOrganizationStorageConfig(admin, selected.organization.id), selected.organization.id), readiness: integrationReadiness() });
  } catch (error: any) { return NextResponse.json({ error: error.message || "Could not load organization storage configuration." }, { status: 500 }); }
}

export async function PUT(request: Request) {
  try {
    const access = await requirePlatformOwner(request); if ("response" in access) return access.response;
    const body = await request.json().catch(() => ({})); const admin = platformAdminClient();
    const selected = await selectedOrganization(admin, body.organization_id); if ("response" in selected) return selected.response;
    const provider = body.provider;
    const existingRoot = provider === "google_drive" && body.existing_root === true;
    const credentialRef = provider === "siteqube_drive" ? String(body.credential_ref || "").trim() : null;
    const driveRootId = (provider === "siteqube_drive" || existingRoot) ? String(body.drive_root_id || "").trim() : null;
    const destinations = (provider === "siteqube_drive" || existingRoot) && body.drive_destination_ids && typeof body.drive_destination_ids === "object" && !Array.isArray(body.drive_destination_ids) ? body.drive_destination_ids : {};
    if (provider === "google_drive" && !existingRoot && (body.drive_root_id || body.drive_destination_ids || body.credential_ref)) return NextResponse.json({ error: "Google Drive folders and credentials are created server-side after OAuth consent." }, { status: 400 });
    if (provider === "siteqube_drive" && !driveRootId) return NextResponse.json({ error: "SiteQube-managed Drive configuration requires a root folder." }, { status: 400 });
    if (provider === "siteqube_drive" && !credentialRef) return NextResponse.json({ error: "SiteQube-managed Drive requires a server-side credential_ref." }, { status: 400 });
    if (!["google_drive", "siteqube_drive", "supabase_storage"].includes(provider)) return NextResponse.json({ error: "Unsupported organization storage provider." }, { status: 400 });
    const persisted = await saveOrganizationStorageConfig(admin, { organizationId: selected.organization.id, provider, credentialRef, driveRootId, driveDestinationIds: destinations, actorUserId: access.user.id, existingRoot });
    await recordAuditEvent(admin, access.user, { organizationId: selected.organization.id, moduleCode: "organization_storage", entityType: "organization_storage_configuration", recordId: selected.organization.id, action: "update", description: "Organization storage configuration changed; verification remains pending." }, request);
    return NextResponse.json({ organizationId: selected.organization.id, provider: persisted.provider, driveRootId: persisted.drive_root_id, driveDestinationIds: persisted.drive_destination_ids || {}, verificationStatus: persisted.verification_status });
  } catch (error: any) { return NextResponse.json({ error: error.message || "Could not save organization storage configuration." }, { status: 500 }); }
}

export async function DELETE(request: Request) {
  try {
    const access = await requirePlatformOwner(request); if ("response" in access) return access.response;
    const body = await request.json().catch(() => ({})); const admin = platformAdminClient();
    const selected = await selectedOrganization(admin, body.organization_id || new URL(request.url).searchParams.get("organization_id")); if ("response" in selected) return selected.response;
    await revokeOrganizationStorageSecret(admin, selected.organization.id, access.user.id);
    await recordAuditEvent(admin, access.user, { organizationId: selected.organization.id, moduleCode: "organization_storage", entityType: "organization_storage_configuration", recordId: selected.organization.id, action: "revoke", description: "Organization storage configuration revoked." }, request);
    return NextResponse.json({ organizationId: selected.organization.id, configured: false, verificationStatus: "failed" });
  } catch (error: any) { return NextResponse.json({ error: error.message || "Could not revoke organization storage configuration." }, { status: 500 }); }
}
