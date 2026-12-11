import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requirePlatformOwner } from "@/lib/serverPlatform";
import { adoptExistingOrganization, ExistingOrganizationAdoptionError } from "@/lib/adoptExistingOrganization";

export async function POST(request: Request) {
  try {
    const permission = await requirePlatformOwner(request);
    if ("response" in permission) return permission.response;

    const body = await request.json();
    const organizationId = String(body?.organization_id || "").trim();
    const hostname = body?.hostname;
    const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

    const [organizationResult, domainResult] = await Promise.all([
      admin.from("organizations").select("id,name,code,status").eq("id", organizationId).maybeSingle(),
      admin.from("organization_domains").select("organization_id,hostname,status").eq("organization_id", organizationId).eq("status", "active"),
    ]);
    if (organizationResult.error) throw organizationResult.error;
    if (domainResult.error) throw domainResult.error;

    const adopted = adoptExistingOrganization({
      organizationId,
      hostname,
      organizations: organizationResult.data ? [organizationResult.data] : [],
      domains: domainResult.data || [],
    });

    return NextResponse.json({ adopted, mutations: { organizations: 0, companies: 0, sites: 0, profiles: 0, memberships: 0, roles: 0, permissions: 0, assignments: 0 } });
  } catch (error: unknown) {
    if (error instanceof ExistingOrganizationAdoptionError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: 404 });
    }
    const message = error instanceof Error ? error.message : "Existing organization adoption failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
