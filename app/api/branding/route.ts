import { NextResponse } from "next/server";
import { createBrandingAdmin, TENANT_BRANDING_BUCKET } from "@/lib/serverTenantBranding";
import { resolveTenantBranding } from "@/lib/tenantBranding";
import { createPrivateStorageAdapter } from "@/lib/storage/privateStorage";
import { resolveTenantHost, trustedRequestHost } from "@/lib/tenantHostname";

export async function GET(request: Request) {
  try {
    const admin = createBrandingAdmin();
    const hostname = trustedRequestHost(request);
    const localOrganizationId = process.env.NODE_ENV === "development"
      && ["localhost", "mrc.sitqubelocal.com"].includes(hostname)
      ? String(process.env.SITEQUBE_LOCAL_TENANT_ORGANIZATION_ID || "").trim()
      : "";
    const localOrganizationCode = process.env.NODE_ENV === "development" && hostname === "mrc.sitqubelocal.com"
      ? String(process.env.SITEQUBE_DEV_TENANT_CODE || "").trim()
      : "";
    const localOrganization = localOrganizationCode
      ? await admin.from("organizations").select("id").eq("code", localOrganizationCode).eq("status", "active").maybeSingle()
      : { data: null, error: null };
    if (localOrganization.error) throw localOrganization.error;
    const mappedOrganizationId = localOrganizationId || localOrganization.data?.id || "";
    const domains = mappedOrganizationId
      ? { data: [{ hostname, organization_id: mappedOrganizationId, status: "active", slug: null }], error: null }
      : await admin.from("organization_domains").select("hostname,organization_id,status,slug").eq("hostname", hostname);
    if (domains.error) throw domains.error;
    const organizationIds = Array.from(new Set((domains.data || []).map((row: any) => row.organization_id).filter(Boolean)));
    const organizations = organizationIds.length
      ? await admin.from("organizations").select("id,name,status").in("id", organizationIds)
      : { data: [], error: null };
    if (organizations.error) throw organizations.error;
    const tenant = resolveTenantHost(hostname, (domains.data || []).map((row: any) => ({ ...row, organizationId: row.organization_id })), organizations.data || []);
    const { data, error } = await admin.from("organization_branding").select("organization_name, logo_path, primary_color, secondary_color, login_tagline").eq("organization_id", tenant.organizationId).maybeSingle();
    if (error) throw error;
    const branding = resolveTenantBranding(
      data
        ? { organizationName: data.organization_name, logoPath: data.logo_path, primaryColor: data.primary_color, secondaryColor: data.secondary_color, loginTagline: data.login_tagline }
        : { organizationName: tenant.organizationName || "SiteQube", primaryColor: "#1769aa", secondaryColor: "#0f3d56", loginTagline: "One platform for projects, people, procurement and operations." },
    );
    if (branding.logoPath) branding.logoUrl = await createPrivateStorageAdapter(admin).createSignedReadUrl({ bucket: TENANT_BRANDING_BUCKET, key: branding.logoPath });
    return NextResponse.json({ ...branding, organizationId: tenant.organizationId, verifiedHostname: tenant.hostname });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Tenant branding is unavailable." }, { status: 404 });
  }
}
