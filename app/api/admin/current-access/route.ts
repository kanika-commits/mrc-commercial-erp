import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { loadActiveAccountContext } from "@/lib/serverAccountAccess";
import { resolveTenantContext } from "@/lib/serverTenantContext";
import { TenantContextError } from "@/lib/tenantContextContract";
import { trustedRequestHost } from "@/lib/tenantHostname";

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

    const initialAccountContext = await loadActiveAccountContext(adminClient, user);
    if ("response" in initialAccountContext) return initialAccountContext.response;

    let organizationId: string | undefined;
    let tenantContext = null;
    const hostname = trustedRequestHost(request);
    const domainResult = await adminClient
      .from("organization_domains")
      .select("organization_id, status")
      .eq("hostname", hostname)
      .eq("status", "active")
      .maybeSingle();
    if (domainResult.error) throw domainResult.error;
    organizationId = domainResult.data?.organization_id || undefined;
    if (!organizationId && !initialAccountContext.isGlobalAccess) return NextResponse.json({ error: "Workspace unavailable." }, { status: 404 });

    if (organizationId) {
      try {
        tenantContext = await resolveTenantContext(adminClient, user, { organizationId, contextSource: "hostname" });
      } catch (error) {
        if (error instanceof TenantContextError) {
          return NextResponse.json({ error: "This account is not a member of the workspace for this hostname. Ask a Platform Owner to add the account to this organization." }, { status: 403 });
        }
        throw error;
      }
    }
    if (organizationId && !tenantContext) {
      return NextResponse.json({ error: "This account is not a member of the workspace for this hostname. Ask a Platform Owner to add the account to this organization." }, { status: 403 });
    }

    const accountContext = organizationId
      ? await loadActiveAccountContext(adminClient, user, { organizationId })
      : initialAccountContext;

    if ("response" in accountContext) {
      return accountContext.response;
    }

    return NextResponse.json({
      ...accountContext,
      organizations: tenantContext?.organizationId ? [tenantContext.organizationId] : accountContext.organizations,
      companies: tenantContext ? tenantContext.companyAccess : accountContext.companies,
      sites: tenantContext ? tenantContext.siteAccess : accountContext.sites,
      enabledModules: tenantContext ? tenantContext.enabledModules : accountContext.enabledModules,
      tenantContext: tenantContext || {
        organizationId: null,
        organizationSlug: null,
        userId: user.id,
        roleCodes: accountContext.roleCodes,
        permissions: accountContext.permissions,
        membershipStatus: null,
        membershipType: null,
        isPlatformOwner: true,
        scope: "platform",
        contextSource: "control-plane",
        enabledModules: [],
        siteAccess: [],
        companyAccess: [],
      },
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || "Failed to load user access." },
      { status: 500 }
    );
  }
}
