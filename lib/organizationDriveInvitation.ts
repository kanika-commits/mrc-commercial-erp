import { createHash, randomBytes } from "node:crypto";

export const DRIVE_INVITATION_TTL_SECONDS = 60 * 60 * 24;

export function createDriveInvitationToken() {
  return randomBytes(32).toString("base64url");
}

export function hashDriveInvitationToken(token: string) {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function invitationExpiry(now = Date.now()) {
  return new Date(now + DRIVE_INVITATION_TTL_SECONDS * 1000).toISOString();
}

export function createInvitationSession() {
  return randomBytes(32).toString("base64url");
}

export function invitationSessionHash(session: string, request: Request) {
  const host = new URL(request.url).host.toLowerCase().replace(/\.+$/, "");
  return createHash("sha256").update(`${session}:${host}`, "utf8").digest("hex");
}

export function invitationSessionCookie(session: string) {
  return `siteqube_drive_invitation_session=${encodeURIComponent(session)}; Path=/; Max-Age=${DRIVE_INVITATION_TTL_SECONDS}; HttpOnly; SameSite=Lax`;
}

export function readInvitationSessionCookie(request: Request) {
  const cookie = request.headers.get("cookie") || "";
  const part = cookie.split(";").map((value) => value.trim()).find((value) => value.startsWith("siteqube_drive_invitation_session="));
  return part ? decodeURIComponent(part.slice("siteqube_drive_invitation_session=".length)) : "";
}

export function invitationBaseUrl() {
  const configured = process.env.SITEQUBE_PUBLIC_BASE_URL?.trim();
  if (!configured) throw new Error("SITEQUBE_PUBLIC_BASE_URL is required before sending Drive invitations.");
  const url = new URL(configured);
  if (process.env.NODE_ENV === "production" && ["localhost", "127.0.0.1", "::1"].includes(url.hostname)) throw new Error("Production Drive invitations cannot use a localhost base URL.");
  return url.origin;
}

export function invitationUrl(token: string) {
  if (!token) throw new Error("Invitation token is required.");
  return `${invitationBaseUrl()}/drive-connect/${encodeURIComponent(token)}`;
}

type OrganizationDomainClient = { from: (table: string) => any };

function normalizedHost(value: string) {
  return value.trim().toLowerCase().replace(/\.+$/, "");
}

function isLocalHost(hostname: string) {
  return hostname === "localhost" || hostname.endsWith(".localhost") || hostname === "127.0.0.1" || hostname === "[::1]" || hostname === "::1";
}

export async function verifiedOrganizationHost(admin: OrganizationDomainClient, organizationId: string) {
  const result = await admin.from("organization_domains").select("hostname").eq("organization_id", organizationId).eq("status", "active").eq("is_primary", true).maybeSingle();
  if (result.error) throw result.error;
  const hostname = normalizedHost(String(result.data?.hostname || ""));
  if (!hostname) throw new Error("The invited organization has no verified primary domain.");
  try {
    const parsed = new URL(`https://${hostname}`);
    if (parsed.hostname !== hostname || parsed.pathname !== "/" || parsed.search || parsed.hash) throw new Error();
  } catch {
    throw new Error("The invited organization has an invalid verified domain.");
  }
  return hostname;
}

export async function organizationInvitationUrl(admin: OrganizationDomainClient, organizationId: string, token: string, options: { allowLocalhost?: boolean } = {}) {
  if (!token) throw new Error("Invitation token is required.");
  const hostname = await verifiedOrganizationHost(admin, organizationId);
  if (isLocalHost(hostname) && !options.allowLocalhost) throw new Error("External Drive invitations cannot use a localhost domain.");
  const protocol = isLocalHost(hostname) ? "http" : "https";
  return `${protocol}://${hostname}/drive-connect/${encodeURIComponent(token)}`;
}

export function requestHost(request: Request) {
  return normalizedHost(new URL(request.url).hostname);
}

export async function assertInvitationHost(admin: OrganizationDomainClient, organizationId: string, request: Request, options: { allowLocalhost?: boolean } = {}) {
  const hostname = await verifiedOrganizationHost(admin, organizationId);
  if (isLocalHost(hostname) && !options.allowLocalhost) throw new Error("This invitation is not available on a localhost domain.");
  if (requestHost(request) !== hostname) throw new Error("This invitation belongs to a different organization workspace.");
  return hostname;
}
