import type { User } from "@supabase/supabase-js";
import { loadActiveAccountContext } from "@/lib/serverAccountAccess";
import {
  resolveTenantContextFromEvidence,
  TenantContextError,
  type ResolveTenantContextOptions,
  type TenantContext,
} from "@/lib/tenantContextContract";
import { resolveTenantHost, trustedRequestHost, TenantHostError } from "@/lib/tenantHostname";

export type TenantMembershipDiagnostic = {
  status: string;
  type: string | null;
  roleIds: string[];
} | null;

export type { TenantContext } from "@/lib/tenantContextContract";

type TenantContextClient = {
  from: (table: string) => any;
};

type ResolverOptions = Partial<ResolveTenantContextOptions>;

function unique(values: Array<unknown>) {
  return Array.from(new Set(values.filter((value): value is string => typeof value === "string" && value.length > 0)));
}

async function loadMembership(admin: TenantContextClient, userId: string, organizationId: string) {
  const result = await admin
    .from("organization_memberships")
    .select("membership_status, membership_type")
    .eq("user_id", userId)
    .eq("organization_id", organizationId)
    .maybeSingle();

  if (result.error) throw result.error;
  if (!result.data) return null;

  const roles = await admin.from("user_roles").select("role_id").eq("user_id", userId);
  if (roles.error) throw roles.error;

  return {
    userId,
    organizationId,
    status: String(result.data.membership_status || "active"),
    type: result.data.membership_type || null,
    roleIds: unique((roles.data || []).map((row: { role_id?: string }) => row.role_id)),
  };
}

async function loadModules(admin: TenantContextClient, organizationId: string) {
  const result = await admin
    .from("organization_modules")
    .select("module_code")
    .eq("organization_id", organizationId)
    .eq("enabled", true)
    .order("module_code");

  if (result.error && result.error.code !== "42P01") throw result.error;
  return unique((result.data || []).map((row: { module_code?: string }) => row.module_code));
}

export async function resolveTenantContext(
  admin: TenantContextClient,
  user: User,
  options: ResolverOptions = {},
): Promise<TenantContext | null> {
  if (!options.contextSource) {
    throw new TenantContextError("MISSING_ORGANIZATION", "A trusted tenant context source is required.");
  }
  const requestedOrganizationId = String(options.organizationId || "").trim() || null;
  const access = await loadActiveAccountContext(
    admin,
    user,
    requestedOrganizationId ? { organizationId: requestedOrganizationId } : {},
  );
  if ("response" in access) return null;

  const organizationRows = requestedOrganizationId
    ? await admin.from("organizations").select("id,status").eq("id", requestedOrganizationId)
    : await admin.from("organizations").select("id,status").in("id", access.organizations);
  if (organizationRows.error) throw organizationRows.error;

  const organizations = organizationRows.data || [];
  const memberships = requestedOrganizationId
    ? [await loadMembership(admin, user.id, requestedOrganizationId)].filter(Boolean)
    : (await Promise.all(access.organizations.map((id) => loadMembership(admin, user.id, id)))).filter(Boolean);
  const modules = requestedOrganizationId ? await loadModules(admin, requestedOrganizationId) : [];
  const assignmentRows = requestedOrganizationId
    ? await admin.from("user_access_assignments").select("organization_id,company_id,site_id").eq("user_id", user.id).eq("organization_id", requestedOrganizationId)
    : { data: [], error: null };
  if (assignmentRows.error) throw assignmentRows.error;
  const companyIds = Array.from(new Set((assignmentRows.data || []).map((row: any) => row.company_id).filter(Boolean)));
  const siteIds = Array.from(new Set((assignmentRows.data || []).map((row: any) => row.site_id).filter(Boolean)));
  const [companies, sites] = await Promise.all([
    companyIds.length ? admin.from("companies").select("id,organization_id,status").in("id", companyIds) : Promise.resolve({ data: [], error: null }),
    siteIds.length ? admin.from("sites").select("id,organization_id,company_id,status").in("id", siteIds) : Promise.resolve({ data: [], error: null }),
  ]);
  if (companies.error) throw companies.error;
  if (sites.error) throw sites.error;
  const domain = requestedOrganizationId
    ? await admin.from("organization_domains").select("slug").eq("organization_id", requestedOrganizationId).eq("status", "active").eq("is_primary", true).maybeSingle()
    : { data: null, error: null };
  if (domain.error) throw domain.error;

  const organizationsWithDomainSlug = (organizations as Array<{ id: string; status: string; slug?: string | null }>).map((organization) => ({
    ...organization,
    slug: organization.id === requestedOrganizationId ? domain.data?.slug || null : null,
  }));

  const normalizedAssignments = (assignmentRows.data || []).map((row: any) => ({
    organizationId: String(row.organization_id || ""),
    companyId: row.company_id || null,
    siteId: row.site_id || null,
  }));

  return resolveTenantContextFromEvidence({
    userId: user.id,
    roleCodes: access.roleCodes,
    permissions: access.permissions,
    organizations: organizationsWithDomainSlug,
    memberships: memberships as any,
    assignments: normalizedAssignments,
    companies: companies.data || [],
    sites: sites.data || [],
    enabledModules: modules,
  }, { ...options, contextSource: options.contextSource });
}

export async function resolveTenantContextForRequest(
  admin: TenantContextClient,
  request: Request,
  user: User,
): Promise<TenantContext | null> {
  let hostname: string;
  try {
    hostname = trustedRequestHost(request);
  } catch (error) {
    if (error instanceof TenantHostError) return null;
    throw error;
  }
  const localDevelopmentOrganizationId = process.env.NODE_ENV === "development"
    && ["localhost", "mrc.sitqubelocal.com"].includes(hostname)
    ? String(process.env.SITEQUBE_LOCAL_TENANT_ORGANIZATION_ID || "").trim()
    : "";
  const localDevelopmentOrganizationCode = process.env.NODE_ENV === "development"
    && hostname === "mrc.sitqubelocal.com"
    ? String(process.env.SITEQUBE_DEV_TENANT_CODE || "").trim()
    : "";
  if (!localDevelopmentOrganizationId && localDevelopmentOrganizationCode) {
    const localOrganization = await admin.from("organizations").select("id").eq("code", localDevelopmentOrganizationCode).eq("status", "active").maybeSingle();
    if (localOrganization.error) throw localOrganization.error;
    if (localOrganization.data?.id) return resolveTenantContext(admin, user, { organizationId: localOrganization.data.id, contextSource: "hostname" });
  }
  if (localDevelopmentOrganizationId) {
    return resolveTenantContext(admin, user, {
      organizationId: localDevelopmentOrganizationId,
      contextSource: "hostname",
    });
  }
  const domains = await admin.from("organization_domains").select("hostname,organization_id,status,slug").eq("hostname", hostname);
  if (domains.error) throw domains.error;
  const organizationIds = unique((domains.data || []).map((row: any) => row.organization_id));
  const organizations = organizationIds.length
    ? await admin.from("organizations").select("id,status").in("id", organizationIds)
    : { data: [], error: null };
  if (organizations.error) throw organizations.error;
  let tenant;
  try {
    const domainEvidence = (domains.data || []).map((row: {
      hostname?: string | null;
      organization_id?: string | null;
      status?: string | null;
      slug?: string | null;
    }) => ({
      hostname: row.hostname || null,
      organizationId: String(row.organization_id || ""),
      status: String(row.status || ""),
      slug: row.slug || null,
    }));
    tenant = resolveTenantHost(hostname, domainEvidence, organizations.data || []);
  } catch (error) {
    if (error instanceof TenantHostError) return null;
    throw error;
  }
  try {
    return await resolveTenantContext(admin, user, { organizationId: tenant.organizationId, contextSource: "hostname" });
  } catch (error) {
    if (error instanceof TenantContextError) return null;
    throw error;
  }
}
