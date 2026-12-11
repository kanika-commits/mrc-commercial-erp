import { createHash, randomBytes } from "node:crypto";

export const OAUTH_STATE_TTL_SECONDS = 600;

export function createOAuthState() {
  return randomBytes(32).toString("base64url");
}

export function hashOAuthValue(value: string) {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

export function hashOAuthSessionForHost(session: string, _request: Request) {
  // OAuth returns to the configured callback origin, which may differ from
  // the tenant subdomain that initiated the flow in local development.
  const host = new URL(process.env.GOOGLE_DRIVE_OAUTH_REDIRECT_URI || "http://localhost").host.toLowerCase().replace(/\.+$/, "");
  return hashOAuthValue(`${session}:${host}`);
}

export function oauthSessionCookie(state: string, request: Request) {
  const callbackHost = new URL(process.env.GOOGLE_DRIVE_OAUTH_REDIRECT_URI || "http://localhost").hostname.toLowerCase();
  const domain = callbackHost === "localhost" && new URL(request.url).hostname.endsWith(".localhost") ? "; Domain=localhost" : "";
  return `siteqube_drive_oauth_session=${encodeURIComponent(state)}; Path=/api/admin/organization-storage/oauth; Max-Age=${OAUTH_STATE_TTL_SECONDS}; HttpOnly; SameSite=Lax${domain}`;
}

export function readOAuthSessionCookie(request: Request) {
  const cookie = request.headers.get("cookie") || "";
  const match = cookie.split(";").map((part) => part.trim()).find((part) => part.startsWith("siteqube_drive_oauth_session="));
  return match ? decodeURIComponent(match.slice("siteqube_drive_oauth_session=".length)) : "";
}

export function assertConfiguredCallback(request: Request) {
  const redirectUri = process.env.GOOGLE_DRIVE_OAUTH_REDIRECT_URI;
  if (!redirectUri) throw new Error("Google OAuth redirect URI is not configured.");
  const expected = new URL(redirectUri);
  const actual = new URL(request.url);
  if (expected.origin !== actual.origin || expected.pathname !== actual.pathname) throw new Error("OAuth callback origin or path does not match configured redirect URI.");
  return redirectUri;
}
