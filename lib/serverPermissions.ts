import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import type { User } from "@supabase/supabase-js";
import { loadActiveAccountContext, type ActiveAccountContext } from "@/lib/serverAccountAccess";
import { resolveTenantContext, resolveTenantContextForRequest } from "@/lib/serverTenantContext";
import { supabaseServerFetch } from "@/lib/serverSupabase";

export type ServerPermission = {
  module_code: string;
  action_code: string;
  allowed: boolean;
};

export type ServerPermissionContext = ActiveAccountContext & {
  tenantContext?: import("@/lib/tenantContextContract").TenantContext | null;
};

function hasPermission(
  permissions: ServerPermission[],
  moduleCode: string,
  actionCode: string
) {
  const acceptedModuleCodes = moduleCode === "work_orders"
    ? ["work_orders", "work_order_forms", "ra_bill_forms"]
    : moduleCode === "ra_bills"
      ? ["ra_bills", "ra_bill_forms"]
      : [moduleCode];
  return permissions.some(
    (permission) =>
      permission.allowed === true &&
      ((permission.module_code === "*" && permission.action_code === "*") ||
        (acceptedModuleCodes.includes(permission.module_code) &&
          permission.action_code === actionCode))
  );
}

function legacyEntitlementCompatibilityEnabled() {
  return (
    (process.env.NODE_ENV === "development" || process.env.VERCEL_ENV === "preview") &&
    process.env.SITEQUBE_LEGACY_ENTITLEMENT_COMPAT === "true"
  );
}

function hasEffectiveModuleEntitlement(
  context: Pick<ServerPermissionContext, "permissions" | "tenantContext">,
  moduleCodes: string[],
) {
  const parentCodes: Record<string, string[]> = {
    invoices: ["accounts", "commercial"],
    itc_claims: ["accounts", "commercial"],
    payments: ["accounts", "commercial"],
    debit_notes: ["accounts", "commercial"],
    credit_notes: ["accounts", "commercial"],
    ra_bills: ["accounts", "commercial"],
    ra_approval: ["accounts", "commercial"],
    work_orders: ["purchase"],
    wo_approval: ["purchase"],
    procurement_purchase_queue: ["purchase"],
    procurement_purchase_orders: ["purchase"],
    purchase_requisitions: ["purchase"],
    purchase_requisition_approval: ["purchase"],
  };
  const enabledModules = context.tenantContext?.enabledModules || [];
  const configured = moduleCodes.some((code) => enabledModules.includes(code) || (parentCodes[code] || []).some((parent) => enabledModules.includes(parent)));
  if (configured) return true;
  if (!legacyEntitlementCompatibilityEnabled()) return false;
  return moduleCodes.some((code) =>
    hasPermission(context.permissions, code, "view") ||
    hasPermission(context.permissions, code, "add") ||
    hasPermission(context.permissions, code, "edit") ||
    hasPermission(context.permissions, code, "approve")
  );
}

export function hasExactPermission(permissions: ServerPermission[], moduleCode: string, actionCode: string) {
  return permissions.some((permission) =>
    permission.allowed === true &&
    ((permission.module_code === "*" && permission.action_code === "*") ||
      (permission.module_code === moduleCode && permission.action_code === actionCode))
  );
}

function isTenantSuperAdmin(context: Pick<ServerPermissionContext, "roleCodes" | "tenantContext">) {
  return context.tenantContext?.scope === "organization" && context.roleCodes.includes("super_admin");
}

function failure(message: string, status: number) {
  return {
    response: NextResponse.json({ error: message }, { status }),
  } as const;
}

export async function loadPermissionContext(request: Request, requestedOrganizationId?: string) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  const token = request.headers.get("authorization")?.replace("Bearer ", "");

  if (!token) {
    return failure("Missing auth token.", 401);
  }

  if (!serviceRoleKey) {
    throw new Error("Missing SUPABASE_SERVICE_ROLE_KEY.");
  }

  const authClient = createClient(supabaseUrl, anonKey, { global: { fetch: supabaseServerFetch } });
  const admin = createClient(supabaseUrl, serviceRoleKey, { global: { fetch: supabaseServerFetch } });

  const {
    data: { user },
    error: userError,
  } = await authClient.auth.getUser(token);

  if (userError) throw userError;

  if (!user) {
    return failure("User not found.", 401);
  }

  const accountContext = await loadActiveAccountContext(
    admin,
    user,
    {},
  );

  if ("response" in accountContext) return accountContext;

  const tenantContext = requestedOrganizationId && accountContext.roleCodes.includes("platform_owner")
    ? await resolveTenantContext(admin, user, { organizationId: requestedOrganizationId, contextSource: "selection" })
    : await resolveTenantContextForRequest(admin, request, user);
  const scopedAccountContext = tenantContext?.organizationId
    ? await loadActiveAccountContext(admin, user, { organizationId: tenantContext.organizationId })
    : accountContext;
  if ("response" in scopedAccountContext) return scopedAccountContext;

  return { ...scopedAccountContext, tenantContext } satisfies ServerPermissionContext;
}

export function hasServerPermission(
  context: Pick<ServerPermissionContext, "permissions" | "roleCodes" | "tenantContext">,
  moduleCode: string,
  actionCode: string
) {
  return (
    (context.tenantContext?.scope === "organization" &&
      context.tenantContext.isPlatformOwner === true &&
      context.roleCodes.includes("platform_owner")) ||
    isTenantSuperAdmin(context) ||
    hasPermission(context.permissions, moduleCode, actionCode)
  );
}

export async function requirePermission(
  request: Request,
  moduleCode: string,
  actionCode: string,
  requestedOrganizationId?: string,
) {
  const context = await loadPermissionContext(request, requestedOrganizationId);

  if ("response" in context) return context;

  const selectedPlatformOwner = context.tenantContext?.scope === "organization" &&
    context.tenantContext.isPlatformOwner === true &&
    context.roleCodes.includes("platform_owner");

  if (!selectedPlatformOwner && !isTenantSuperAdmin(context) && !hasPermission(context.permissions, moduleCode, actionCode)) {
    return failure(
      `You do not have permission to ${actionCode} ${moduleCode}.`,
      403
    );
  }

  const disabled = temporarilyDisabledRpcOperation(request);
  if (disabled) return failure(disabled, 503);

  const entitlement = await enforceOrganizationModule(request, context, moduleCode);
  if ("response" in entitlement) return entitlement;

  return entitlement;
}

function temporarilyDisabledRpcOperation(request: Request) {
  const pathname = new URL(request.url).pathname;
  if (request.method === "DELETE" && /^\/api\/work-orders\/pilot-ra-bills\/[^/]+$/.test(pathname)) {
    return "Pilot RA Bill hard-delete is temporarily unavailable until SQL-level organization ownership is installed.";
  }
  if (request.method === "POST" && /^\/api\/work-orders\/pilot-ra-bills\/approvals\/[^/]+$/.test(pathname)) {
    return "Pilot RA Bill approval and send-back are temporarily unavailable until SQL-level organization ownership is installed.";
  }
  return null;
}

export async function requireAnyPermission(
  request: Request,
  checks: Array<{ moduleCode: string; actionCode: string }>
) {
  const context = await loadPermissionContext(request);

  if ("response" in context) return context;

  const selectedPlatformOwner = context.tenantContext?.scope === "organization" &&
    context.tenantContext.isPlatformOwner === true &&
    context.roleCodes.includes("platform_owner");
  const tenantSuperAdmin = isTenantSuperAdmin(context);
  const allowed = selectedPlatformOwner || tenantSuperAdmin || checks.some((check) =>
    hasPermission(context.permissions, check.moduleCode, check.actionCode)
  );

  if (!allowed) {
    return failure("You do not have permission to perform this action.", 403);
  }

  const entitled = [];
  for (const check of checks) {
    if (!selectedPlatformOwner && !tenantSuperAdmin && !hasPermission(context.permissions, check.moduleCode, check.actionCode)) continue;
    const result = await enforceOrganizationModule(request, context, check.moduleCode);
    if (!("response" in result)) entitled.push(result);
  }
  if (entitled.length === 0) return failure("The requested module is not enabled for this organization.", 403);

  return entitled[0];
}

async function enforceOrganizationModule(
  request: Request,
  context: ServerPermissionContext,
  moduleCode: string,
) {
  // loadPermissionContext already resolved and authenticated the tenant from
  // the trusted request host. Re-resolving it here made every permissioned
  // list request repeat the full membership, assignment, module, company, and
  // site query chain, which could leave otherwise authorized pages hanging.
  const tenant = context.tenantContext;
  if (tenant) {
    const acceptedModuleCodes = moduleCode === "work_orders"
      ? ["work_orders", "work_order_forms", "ra_bill_forms"]
      : moduleCode === "ra_bills"
        ? ["ra_bills", "ra_bill_forms"]
        : [moduleCode];
    if (!hasEffectiveModuleEntitlement(context, acceptedModuleCodes)) {
      return failure(`The ${moduleCode} module is not enabled for this organization.`, 403);
    }
    return { ...context, tenantContext: tenant } as ServerPermissionContext & { tenantContext: typeof tenant };
  }

  // Platform Owner control-plane APIs deliberately remain global, but a
  // tenant-facing API must never use that role as an entitlement bypass.
  const pathname = new URL(request.url).pathname;
  if (context.roleCodes.includes("platform_owner") && pathname.startsWith("/api/admin/")) {
    return context;
  }

  return failure("Tenant context could not be verified.", 403);
}

export async function requireExactPermission(request: Request, moduleCode: string, actionCode: string) {
  const context = await loadPermissionContext(request);
  if ("response" in context) return context;
  const tenant = await enforceOrganizationModule(request, context, moduleCode);
  if ("response" in tenant) return tenant;
  if (isTenantSuperAdmin(context) || hasExactPermission(context.permissions, moduleCode, actionCode)) return tenant;
  return failure("You do not have permission to perform this action.", 403);
}
