import { NextResponse } from "next/server";
import { platformAdminClient, requirePlatformOwner } from "@/lib/serverPlatform";

export async function GET(request: Request) {
  try {
    const access = await requirePlatformOwner(request);
    if ("response" in access) return access.response;
    const admin = platformAdminClient();
    const [orgs, memberships, modules, domains] = await Promise.all([
      admin.from("organizations").select("id,name,code,status,created_at").order("created_at", { ascending: false }),
      admin.from("organization_memberships").select("id", { count: "exact", head: true }),
      admin.from("organization_modules").select("id", { count: "exact", head: true }),
      admin.from("organization_domains").select("id", { count: "exact", head: true }),
    ]);
    for (const result of [orgs, memberships, modules, domains]) if (result.error) throw result.error;
    const ids = (orgs.data || []).map((row: any) => row.id);
    const [moduleRows, domainRows] = ids.length ? await Promise.all([
      admin.from("organization_modules").select("organization_id").in("organization_id", ids),
      admin.from("organization_domains").select("organization_id").in("organization_id", ids),
    ]) : [{ data: [], error: null }, { data: [], error: null }];
    if (moduleRows.error || domainRows.error) throw moduleRows.error || domainRows.error;
    return NextResponse.json({
      metrics: { organizations: orgs.data?.length || 0, platformUsers: memberships.count || 0, managedEntitlements: modules.count || 0, configuredDomains: domains.count || 0 },
      organizations: (orgs.data || []).map((org: any) => ({
        ...org,
        entitlementMode: (moduleRows.data || []).some((row: any) => row.organization_id === org.id) ? "Managed" : "Legacy / Existing Access",
        domainStatus: (domainRows.data || []).some((row: any) => row.organization_id === org.id) ? "Configured" : "Not configured",
      })),
    });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Failed to load platform overview." }, { status: 500 });
  }
}
