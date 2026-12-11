import { NextResponse } from "next/server";
import { platformAdminClient, requirePlatformOwner } from "@/lib/serverPlatform";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const access = await requirePlatformOwner(request);
    if ("response" in access) return access.response;
    const { id } = await params;
    const admin = platformAdminClient();
    const [organization, modules, domains, memberships, companies, sites] = await Promise.all([
      admin.from("organizations").select("id,name,code,status,created_at").eq("id", id).maybeSingle(),
      admin.from("organization_modules").select("module_code,enabled").eq("organization_id", id).order("module_code"),
      admin.from("organization_domains").select("hostname,slug,status,is_primary").eq("organization_id", id),
      admin.from("organization_memberships").select("id,user_id,membership_status,created_at").eq("organization_id", id),
      admin.from("companies").select("id", { count: "exact", head: true }).eq("organization_id", id),
      admin.from("sites").select("id", { count: "exact", head: true }).eq("organization_id", id),
    ]);
    if (organization.error) throw organization.error;
    if (!organization.data) return NextResponse.json({ error: "Organization not found." }, { status: 404 });
    for (const result of [modules, domains, memberships, companies, sites]) if (result.error) throw result.error;
    return NextResponse.json({
      organization: organization.data,
      entitlementMode: (modules.data || []).length ? "Managed" : "Legacy",
      modules: modules.data || [], domains: domains.data || [], memberships: memberships.data || [],
      businessSummary: { companies: companies.count || 0, sites: sites.count || 0 },
    });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Failed to load organization." }, { status: 500 });
  }
}
