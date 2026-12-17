import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { applyCanonicalModuleGroupNames } from "@/lib/moduleDisplayNames";
import { filterVisibleModuleNavigation } from "@/lib/defaultModuleNavigation";
import { loadActiveAccountContext } from "@/lib/serverAccountAccess";
import { resolveTenantContextForRequest } from "@/lib/serverTenantContext";
import { PLATFORM_OWNER_DESTINATIONS } from "@/lib/navigationRegistry";

type Permission = {
  module_code: string;
  action_code: string;
  allowed: boolean;
};

const MODULE_NAVIGATION_TTL_MS = 60 * 1000;

type ModuleNavigation = {
  groups: any[];
  modules: any[];
};

let moduleNavigationCache:
  | {
      expiresAt: number;
      value: ModuleNavigation;
    }
  | null = null;

export async function GET(request: Request) {
  try {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
    const token = request.headers.get("authorization")?.replace("Bearer ", "");

    if (!token) {
      return NextResponse.json({ error: "Missing auth token." }, { status: 401 });
    }

    if (!serviceRoleKey) {
      throw new Error("Missing SUPABASE_SERVICE_ROLE_KEY.");
    }

    const authClient = createClient(supabaseUrl, anonKey);
    const adminClient = createClient(supabaseUrl, serviceRoleKey);
    const {
      data: { user },
      error: userError,
    } = await authClient.auth.getUser(token);

    if (userError) throw userError;

    if (!user) {
      return NextResponse.json({ error: "User not found." }, { status: 401 });
    }

    // A Platform Owner's root context is the control plane. It must not be
    // converted into tenant access merely because the browser happens to be
    // on a registered tenant hostname (or localhost). Tenant business access
    // still requires an explicit organization context and its entitlements.
    const initialAccountContext = await loadActiveAccountContext(adminClient, user);
    if ("response" in initialAccountContext) return initialAccountContext.response;
    let tenantContext;
    // A registered tenant hostname is an explicit tenant-context signal,
    // including for Platform Owners. Resolve it through the same membership,
    // entitlement, and assignment checks as every other tenant session. Only
    // an unresolved hostname keeps a Platform Owner in the control plane.
    tenantContext = await resolveTenantContextForRequest(adminClient, request, user);
    if (!tenantContext && initialAccountContext.isGlobalAccess) {
      tenantContext = {
        organizationId: null,
        organizationSlug: null,
        userId: user.id,
        roleCodes: initialAccountContext.roleCodes,
        permissions: initialAccountContext.permissions,
        membershipStatus: null,
        membershipType: null,
        isPlatformOwner: true,
        scope: "platform" as const,
        contextSource: "control-plane" as const,
        enabledModules: [],
        siteAccess: [],
        companyAccess: [],
      };
    } else if (!tenantContext) {
      return NextResponse.json({ error: "This account is not a member of the workspace for this hostname. Ask a Platform Owner to add the account to this organization." }, { status: 403 });
    }

    const navigationPromise =
      moduleNavigationCache && moduleNavigationCache.expiresAt > Date.now()
        ? Promise.resolve(moduleNavigationCache.value)
        : Promise.all([
            adminClient
              .from("erp_module_groups")
              .select("id, module_code, module_name, route, sort_order, status")
              .eq("status", "active")
              .order("sort_order"),
            adminClient
              .from("erp_modules")
              .select("id, module_group, module_code, module_name, route, sort_order, status")
              .eq("status", "active")
              .order("sort_order"),
          ]).then(([groups, modules]) => {
            if (groups.error) throw groups.error;
            if (modules.error) throw modules.error;

            const value = filterVisibleModuleNavigation({
              groups: applyCanonicalModuleGroupNames(groups.data || []),
              modules: modules.data || [],
            });

            if (value.groups.length > 0 || value.modules.length > 0) {
              moduleNavigationCache = {
                expiresAt: Date.now() + MODULE_NAVIGATION_TTL_MS,
                value,
              };
            }

            return value;
          });

    // Entitlements are tenant data. Resolve them using the same trusted
    // hostname-selected organization used for the membership check; loading
    // the account without this scope can both omit the tenant's modules from
    // the browser payload and leak another organization into a multi-tenant
    // account's effective access state.
    const accountContext = tenantContext?.organizationId
      ? await loadActiveAccountContext(adminClient, user, { organizationId: tenantContext.organizationId })
      : initialAccountContext;

    if ("response" in accountContext) return accountContext.response;

    const tenantScoped = tenantContext.scope === "organization";
    const browserAccess = {
      user,
      roleCodes: accountContext.roleCodes,
      permissions: accountContext.permissions as Permission[],
      organizations: tenantScoped && tenantContext.organizationId
        ? [tenantContext.organizationId]
        : accountContext.organizations,
      companies: tenantScoped ? tenantContext.companyAccess : accountContext.companies,
      sites: tenantScoped ? tenantContext.siteAccess : accountContext.sites,
      enabledModules: tenantScoped ? tenantContext.enabledModules : accountContext.enabledModules,
      isGlobalAccess: accountContext.isGlobalAccess,
      canAccessControlPlane: accountContext.canAccessControlPlane,
      tenantContext,
    };

    const moduleNavigation = await navigationPromise;
    if (tenantContext.scope === "platform") {
      const existing = new Set(moduleNavigation.modules.map((module) => module.module_code));
      const controlPlaneModules = PLATFORM_OWNER_DESTINATIONS
        .filter((destination) => !existing.has(destination.moduleCode))
        .map((destination, index) => ({
          id: `platform-owner-${destination.moduleCode}`,
          module_group: "administration",
          module_code: destination.moduleCode,
          module_name: destination.label,
          route: destination.route,
          sort_order: index + 1,
          status: "active",
        }));
      if (controlPlaneModules.length > 0) {
        moduleNavigation.modules = [...controlPlaneModules, ...moduleNavigation.modules];
      }
    }

    return NextResponse.json({
      user,
      access: browserAccess,
      moduleNavigation,
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || "Failed to load app bootstrap." },
      { status: 500 },
    );
  }
}
