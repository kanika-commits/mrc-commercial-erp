import { createClient } from "@supabase/supabase-js";
import { loadActiveAccountContext } from "@/lib/serverAccountAccess";
import { resolveTenantContextForRequest } from "@/lib/serverTenantContext";
import { hasModuleEntitlement } from "@/lib/moduleEntitlements";

export async function requireTenantVendorPermission(
  request: Request,
  actionCode: "view" | "add" | "edit" | "delete",
) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  const token = request.headers.get("authorization")?.replace("Bearer ", "");
  if (!token) return { error: "Missing auth token.", status: 401 } as const;

  const authClient = createClient(url, anonKey);
  const admin = createClient(url, serviceRoleKey);
  const { data: { user }, error } = await authClient.auth.getUser(token);
  if (error) throw error;
  if (!user) return { error: "User not found.", status: 401 } as const;

  const tenant = await resolveTenantContextForRequest(admin, request, user);
  if (!tenant) return { error: "Tenant context could not be verified.", status: 403 } as const;
  const organizationId = tenant.organizationId;
  if (!organizationId) return { error: "Tenant organization could not be verified.", status: 403 } as const;
  if (!hasModuleEntitlement(tenant.enabledModules, "vendors")) {
    return { error: "The vendors module is not enabled for this organization.", status: 403 } as const;
  }

  const account = await loadActiveAccountContext(admin, user, { organizationId });
  if ("response" in account) return { error: "Tenant account access could not be verified.", status: 403 } as const;
  const allowed = account.roleCodes.includes("super_admin") || account.roleCodes.includes("platform_owner") || account.permissions.some((permission) =>
    permission.allowed === true &&
    permission.module_code === "vendors" &&
    permission.action_code === actionCode,
  );
  if (!allowed) return { error: `You do not have permission to ${actionCode} vendors.`, status: 403 } as const;
  return { user, roleCodes: account.roleCodes, organizationId } as const;
}
