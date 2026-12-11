import type { ServerPermissionContext } from "@/lib/serverPermissions";
import { resolveTenantHost, trustedRequestHost } from "@/lib/tenantHostname";

type ServiceClient = any;

export type OrganizationScope = string[] | null;

function uniqueIds(rows: any[], key: string) {
  return Array.from(
    new Set(
      (rows || [])
        .map((row) => row?.[key])
        .filter((id: unknown): id is string => typeof id === "string" && id.length > 0)
    )
  );
}

export function isGlobalScope(scope: OrganizationScope) {
  return scope === null;
}

export function isInOrganizationScope(
  scope: OrganizationScope,
  organizationId: string | null | undefined
) {
  if (scope === null) return true;
  if (!organizationId) return false;
  return scope.includes(organizationId);
}

export async function loadActorOrganizationScope(
  admin: ServiceClient,
  context: Pick<ServerPermissionContext, "user" | "roleCodes" | "permissions" | "tenantContext">
): Promise<OrganizationScope> {
  const tenantOrganizationId = context.tenantContext?.scope === "organization"
    ? context.tenantContext.organizationId
    : null;
  if (tenantOrganizationId) return [tenantOrganizationId];

  const trustedOrganizationId = (context as ServerPermissionContext & { __trustedOrganizationId?: string }).__trustedOrganizationId;
  if (trustedOrganizationId) return [trustedOrganizationId];

  if (context.roleCodes.includes("platform_owner")) {
    return null;
  }

  return loadOrganizationScopeForUser(admin, context.user.id);
}

export async function loadOrganizationScopeForUser(
  admin: ServiceClient,
  userId: string
): Promise<OrganizationScope> {
  const { data: userRoles, error: userRolesError } = await admin
    .from("user_roles")
    .select("role_id")
    .eq("user_id", userId);

  if (userRolesError) throw userRolesError;

  const roleIds = uniqueIds(userRoles || [], "role_id");

  if (roleIds.length > 0) {
    const { data: roles, error: rolesError } = await admin
      .from("roles")
      .select("role_code")
      .in("id", roleIds);

    if (rolesError) throw rolesError;

    const roleCodes = uniqueIds(roles || [], "role_code");
    if (roleCodes.includes("platform_owner")) {
      return null;
    }
  }

  const { data, error } = await admin
    .from("user_access_assignments")
    .select("organization_id")
    .eq("user_id", userId);

  if (error) throw error;

  return uniqueIds(data || [], "organization_id");
}

export function applyOrganizationScope<T extends { in: Function }>(
  query: T,
  scope: OrganizationScope,
  column = "organization_id"
) {
  if (scope === null) return query;
  if (scope.length === 0) return null;
  return query.in(column, scope);
}

export function resolveWriteOrganizationId(
  scope: OrganizationScope,
  requestedOrganizationId?: string | null
) {
  const requested = String(requestedOrganizationId || "").trim();

  if (scope === null) {
    // Global authority still needs an explicit target for a tenant write.
    // Never infer a historical/default organization when the caller omits it.
    return requested || null;
  }

  if (requested) {
    return scope.includes(requested) ? requested : null;
  }

  return scope.length === 1 ? scope[0] : null;
}

export async function resolveActiveOrganizationSelection(
  admin: ServiceClient,
  scope: OrganizationScope,
  requestedOrganizationId?: string | null,
) {
  const requested = String(requestedOrganizationId || "").trim();
  const organizationId = scope === null
    ? requested
    : requested
      ? (scope.includes(requested) ? requested : null)
      : (scope.length === 1 ? scope[0] : null);
  if (!organizationId) return null;
  const { data, error } = await admin.from("organizations").select("id,status").eq("id", organizationId).eq("status", "active").maybeSingle();
  if (error) throw error;
  return data?.id || null;
}

/**
 * Resolve a tenant-host organization for a global caller without weakening
 * control-plane requests, which still require an explicit organization ID.
 */
export async function resolveTrustedHostOrganization(
  admin: ServiceClient,
  request: Request,
) {
  const hostname = trustedRequestHost(request);
  const domainsResult = await admin
    .from("organization_domains")
    .select("hostname, organization_id, status, slug")
    .eq("hostname", hostname);
  if (domainsResult.error) throw domainsResult.error;
  if (!domainsResult.data || domainsResult.data.length === 0) return null;

  const organizationIds = uniqueIds(
    domainsResult.data.map((row: any) => ({ id: row.organization_id })),
    "id",
  );
  const organizationsResult = await admin
    .from("organizations")
    .select("id, name, status")
    .in("id", organizationIds);
  if (organizationsResult.error) throw organizationsResult.error;

  return resolveTenantHost(
    hostname,
    domainsResult.data.map((row: any) => ({
      hostname: row.hostname,
      organizationId: row.organization_id,
      status: row.status,
      slug: row.slug,
    })),
    organizationsResult.data || [],
  ).organizationId;
}
