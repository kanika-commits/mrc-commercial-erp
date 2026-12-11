import { NextResponse } from "next/server";
import { adminClient, APPROVAL_MODULE, ITEM_MODULE, REQUISITION_MODULE } from "@/lib/serverProcurementAccess";
import { requirePurchaseOrderAny } from "@/lib/serverPurchaseOrderAccess";
import { resolveTenantContextForRequest } from "@/lib/serverTenantContext";

export async function GET(request: Request) {
  try {
    const auth = await requirePurchaseOrderAny(request, [
      { moduleCode: ITEM_MODULE, actionCode: "view" },
      { moduleCode: REQUISITION_MODULE, actionCode: "view" },
      { moduleCode: REQUISITION_MODULE, actionCode: "add" },
      { moduleCode: APPROVAL_MODULE, actionCode: "view" },
    ]);
    if ("response" in auth) return auth.response;
    const admin = adminClient();
    const tenant = await resolveTenantContextForRequest(admin, request, auth.user);
    if (!tenant?.organizationId) return NextResponse.json({ error: "Tenant context could not be verified." }, { status: 403 });
    const scoped = (table: string, columns: string, order: string) => admin.from(table).select(columns).eq("organization_id", tenant.organizationId).neq("status", "deleted").order(order);
    const companiesQuery = scoped("companies", "id, organization_id, company_name, company_code, status", "company_name");
    const sitesQuery = scoped("sites", "id, organization_id, company_id, site_name, site_code, status", "site_name");
    const itemsQuery = scoped("procurement_items", "id, organization_id, item_code, item_name, item_type_id, item_group_id, item_category, default_uom_id, description, hsn_sac, status", "item_name");
    const uomsQuery = scoped("procurement_uoms", "id, organization_id, uom_code, uom_name, status, sort_order", "sort_order");
    const typesQuery = scoped("procurement_item_types", "id, organization_id, type_code, type_name, status, sort_order", "sort_order");
    const groupsQuery = scoped("procurement_item_groups", "id, organization_id, item_type_id, group_code, group_name, status, sort_order", "sort_order");
    const [companies, sites, items, uoms, itemTypes, itemGroups] = await Promise.all([companiesQuery, sitesQuery, itemsQuery, uomsQuery, typesQuery, groupsQuery]);
    for (const result of [companies, sites, items, uoms, itemTypes, itemGroups]) if (result.error) throw result.error;
    return NextResponse.json({ companies: companies.data || [], sites: sites.data || [], items: items.data || [], uoms: uoms.data || [], item_types: itemTypes.data || [], item_groups: itemGroups.data || [] }, { headers: { "Cache-Control": "no-store" } });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || "Failed to load procurement lookups." }, { status: 500 });
  }
}
