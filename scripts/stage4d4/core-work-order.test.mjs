import { beforeEach, describe, expect, it, vi } from "vitest";

const state = { userId: "user-a", host: "mrc.local", writes: [], sideEffects: [] };
const rows = {
  organization_domains: [{ hostname: "mrc.local", organization_id: "org-a", status: "active", slug: "mrc" }],
  organizations: [{ id: "org-a", slug: "mrc", status: "active" }, { id: "org-b", slug: "b", status: "active" }],
  organization_memberships: [{ user_id: "user-a", organization_id: "org-a", membership_status: "active", membership_type: "member" }], user_roles: [], organization_modules: [],
  user_access_assignments: [{ user_id: "user-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a" }],
  companies: [{ id: "company-a", organization_id: "org-a", company_code: "A", company_name: "A Company", status: "active" }, { id: "company-b", organization_id: "org-b", company_code: "B", status: "active" }],
  sites: [{ id: "site-a", organization_id: "org-a", site_code: "SITE", site_name: "A Site", status: "active" }, { id: "site-b", organization_id: "org-b", site_code: "B", status: "active" }],
  vendors: [{ id: "vendor-a", organization_id: "org-a", vendor_name: "A", status: "active" }, { id: "vendor-b", organization_id: "org-b", vendor_name: "B", status: "active" }],
  work_orders: [{ id: "wo-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", wo_number: "SITE/A/101", status: "active", approval_status: "pending" }, { id: "wo-b", organization_id: "org-b", company_id: "company-b", site_id: "site-b", wo_number: "B/B/101", status: "active", approval_status: "pending" }],
  work_order_vendors: [], work_order_documents: [], work_order_drive_folders: [], work_order_items: [], work_order_files: [],
  roles: [], user_permissions: [], role_permissions: [], vendor_contacts: [{ id: "vendor-contact-a", organization_id: "org-a", vendor_id: "vendor-a", contact_name: "A Contact", contact_number: "111", email: "a@test", designation: "Manager", is_primary: true }], procurement_company_letterheads: [{ id: "letterhead-a", organization_id: "org-a", company_id: "company-a", letterhead_name: "A Letterhead", status: "active" }], company_po_terms_templates: [{ id: "terms-a", organization_id: "org-a", company_id: "company-a", template_name: "A Terms", status: "active", sections: [{ id: "section-a", heading: "Terms", clause_body: "A clause", sort_order: 1, status: "active" }] }], company_po_terms_sections: [], company_gst_registrations: [{ id: "gst-a", organization_id: "org-a", company_id: "company-a", gstin: "GST-A", legal_name: "A Legal", trade_name: "A Trade", state: "State", state_code: "ST", registration_type: "regular", status: "active" }], company_billing_addresses: [{ id: "billing-a", organization_id: "org-a", company_id: "company-a", gst_registration_id: "gst-a", label: "A Billing", address_line1: "A Street", city: "A City", state: "State", pincode: "000000", status: "active" }], site_delivery_locations: [{ id: "delivery-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", billing_address_id: "billing-a", billing_address: { id: "billing-a", gst_registration_id: "gst-a" }, location_name: "A Delivery", address: "A Site", status: "active" }], site_contacts: [{ id: "contact-a", organization_id: "org-a", site_id: "site-a", contact_name: "A Site Contact", designation: "Engineer", mobile: "111", email: "site-a@test", contact_type: "site", status: "active" }], work_order_item_masters: [{ id: "item-a", organization_id: "org-a", item_header: "A Item", description: "A Item Description", unit: "EA", mode_of_measurement: "Each", status: "active" }],
};
function clone(x) { return JSON.parse(JSON.stringify(x)); }
function valueAt(row, key) { return key.split(".").reduce((value, part) => value?.[part], row); }
function builder(table) {
  let result = clone(rows[table] || []); const filters = [];
  const q = {
    select() { return q; }, eq(k,v) { filters.push(["eq",k,v]); result=result.filter(r=>valueAt(r,k)===v); return q; },
    in(k,v) { filters.push(["in",k,v]); result=result.filter(r=>v.includes(r[k])); return q; },
    ilike(k,v) { filters.push(["ilike",k,v]); const n=String(v).toLowerCase().replaceAll("%",""); result=result.filter(r=>String(r[k]||"").toLowerCase().includes(n)); return q; },
    like(k,v) { return q.ilike(k,v); }, neq(k,v) { result=result.filter(r=>r[k]!==v); return q; }, not() { return q; }, order() { return q; }, limit() { return q; }, range() { return q; },
    maybeSingle() { return Promise.resolve({ data: result[0] || null, error: null }); },
    single() { return Promise.resolve({ data: result[0] || { id: "created-wo", organization_id: "org-a", wo_number: "SITE/A/102" }, error: null }); },
    then(resolve,reject) { return Promise.resolve({ data: result, error: null, count: result.length }).then(resolve,reject); },
    insert(payload) { const inserted = { ...(Array.isArray(payload) ? payload[0] : payload), id: (Array.isArray(payload) ? payload[0]?.id : payload?.id) || (table === "work_order_vendors" ? "vendor-link-a" : "created-wo") }; rows[table] = [...(rows[table] || []), inserted]; result = [inserted]; state.writes.push({ op:"insert", table, payload: inserted }); return q; },
    update(payload) { state.writes.push({ op:"update", table, payload, filters }); return q; },
    delete() { state.writes.push({ op:"delete", table, filters }); return q; },
    upsert(payload) { state.writes.push({ op:"upsert", table, payload, filters }); return q; },
  }; return q;
}
const db = { from: builder, auth: { getUser: async () => ({ data: { user: { id: "user-a", email: "a@test", user_metadata: {} } }, error: null }) }, rpc: async (name,args) => { state.writes.push({ op:"rpc", name, args }); return { data: name === "allocate_work_order_drive_serial" ? 101 : { id: "wo-a" }, error: null }; }, storage: { from: () => ({ upload: async (...a) => { state.sideEffects.push(["upload",a]); return { data:{},error:null }; }, remove: async (...a) => { state.sideEffects.push(["remove",a]); return { data:{},error:null }; }, getPublicUrl: p => ({ data:{ publicUrl:`https://storage.invalid/${p}` } }), download: async () => ({ data:new Blob(["pdf"]),error:null }) }) } };
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic.invalid"; process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic"; process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "synthetic";
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => db) }));
vi.mock("@/lib/serverPermissions", () => ({ requirePermission: vi.fn(async () => ({ user:{ id:state.userId,email:"a@test",user_metadata:{} }, permissions:[], roleCodes:[], organizations:["org-a"], companies:["company-a"], sites:["site-a"], isGlobalAccess:false })), requireAnyPermission: vi.fn(async () => ({ user:{ id:state.userId,email:"a@test",user_metadata:{} }, permissions:[], roleCodes:[], organizations:["org-a"], companies:["company-a"], sites:["site-a"], isGlobalAccess:false })), hasServerPermission: vi.fn(()=>true) }));
vi.mock("@/lib/serverAccountAccess", () => ({ loadActiveAccountContext: vi.fn(async () => ({ roleCodes:[], permissions:[], organizations:["org-a"] })) }));
vi.mock("@/lib/serverDeleteAudit", () => ({ requireDeletePermission: vi.fn(async (_db,user) => ({ user })) }));
vi.mock("@/lib/auditEvent", () => ({ recordAuditEvent: vi.fn(async () => {}) }));
vi.mock("@/lib/serverNotificationRecipients", () => ({ resolveNotificationRecipients: vi.fn(async () => []), insertNotificationOnce: vi.fn(async () => {}) }));
vi.mock("@/src/lib/googleDrive", () => ({ createWorkOrderDriveFolder: vi.fn(async () => { state.sideEffects.push(["drive-create"]); return { folder_id:"f",folder_name:"n",ra_bills_folder_id:"r",invoices_folder_id:"i",debit_notes_folder_id:"d",contractor_docs_folder_id:"c",work_order_file_id:"file",work_order_file_url:"https://drive.google.com/file",work_order_file_name:"wo.pdf" }; }), uploadDriveFile: vi.fn() }));
vi.mock("@/lib/fileOptimization", () => ({ optimizeUploadFile: vi.fn(async (b,_m,n) => ({ buffer:b,fileName:n,mimeType:"application/pdf" })) }));
vi.mock("@/lib/workOrderPilotDriveSync.server", () => ({ syncPilotWorkOrderToDrive: vi.fn(async () => {}) }));

const req = (method="GET", body, host=state.host) => new Request(`http://${host}/api/work-orders`, { method, headers:{ host, authorization:"Bearer synthetic", ...(body ? {"content-type":"application/json"}: {}) }, body:body ? JSON.stringify(body):undefined });
const multipart = () => { const f=new FormData(); f.set("company_id","company-a"); f.set("site_id","site-a"); f.set("vendor_id","vendor-a"); f.set("wo_number","SITE/A/102"); f.set("wo_date","2026-01-01"); f.set("wo_type","Contractor"); f.set("wo_value","10"); f.set("gst_percent","0"); f.set("vendor_role","Main Contractor"); f.set("work_order_file",new File(["pdf"],"wo.pdf",{type:"application/pdf"})); return new Request(`http://${state.host}/api/work-orders`,{method:"POST",headers:{host:state.host,authorization:"Bearer synthetic"},body:f}); };
beforeEach(()=>{ state.userId="user-a"; state.host="mrc.local"; state.writes=[]; state.sideEffects=[]; });

describe("Stage 4E-2 actual core Work Order handlers", () => {
  it("updates and deletes Tenant A's Work Order through the real handlers", async () => {
    const patch = await import("../../app/api/work-orders/[id]/route.ts"); const root = await import("../../app/api/work-orders/route.ts");
    const updated = await patch.PATCH(req("PATCH",{action:"update_details",description:"Tenant A update"}),{params:Promise.resolve({id:"wo-a"})}); expect(updated.status).toBe(200);
    const deleted = await root.DELETE(new Request("http://mrc.local/api/work-orders?work_order_id=wo-a",{method:"DELETE",headers:{host:"mrc.local",authorization:"Bearer synthetic","content-type":"application/json"},body:JSON.stringify({deletion_reason:"Tenant A test deletion reason"})})); expect(deleted.status).toBe(200);
    expect(state.writes.some(w=>w.op==="update"&&w.table==="work_orders")).toBe(true); expect(state.writes.some(w=>w.op==="rpc"&&w.name==="delete_work_order_atomic")).toBe(true);
  });
  it("creates through the real legacy POST and keeps pending documents out of Drive", async () => {
    const root = await import("../../app/api/work-orders/route.ts"); const response = await root.POST(multipart()); expect(response.status).toBe(200); expect(state.writes.some(w=>w.op==="insert"&&w.table==="work_orders"&&w.payload.organization_id==="org-a")).toBe(true); expect(state.sideEffects.some(x=>x[0]==="drive-create")).toBe(false);
  });
  it("creates through the tenant-scoped Work Order create handler without Drive", async () => {
    const route = await import("../../app/api/work-orders/create/route.ts");
    const payload = {
      draft_only: true, company_id: "company-a", site_id: "site-a", vendor_id: "vendor-a", wo_number: "SITE/A/102", wo_date: "2026-01-02", wo_type: "Contractor (SITC)", gst_percent: 0,
      master_selection: { gst_registration_id: "gst-a", billing_address_id: "billing-a", delivery_location_id: "delivery-a", letterhead_id: "letterhead-a", terms_template_id: "terms-a" },
      contact_selection: { billing_contact_id: "contact-a", delivery_contact_id: "contact-a" }, work_order_key_terms: { inclusions: ["Included"], exclusions: ["Excluded"] },
      items: [{ item_master_id: "item-a", quantity: 1, unit_rate: 10, gst_percent: 0 }],
    };
    const response = await route.POST(req("POST", payload));
    expect(response.status, await response.clone().text()).toBe(201);
    expect(state.writes.some((write) => write.op === "insert" && write.table === "work_orders" && write.payload.organization_id === "org-a")).toBe(true);
    expect(state.sideEffects.some((effect) => effect[0] === "drive-create")).toBe(false);
  });
  it("rejects foreign IDs and mismatched hosts before mutation or side effects", async () => {
    const patch = await import("../../app/api/work-orders/[id]/route.ts"); const root = await import("../../app/api/work-orders/route.ts");
    const before=state.writes.length; expect((await patch.PATCH(req("PATCH",{action:"update_details",description:"bad"}),{params:Promise.resolve({id:"wo-b"})})).status).toBeGreaterThanOrEqual(400); state.host="unknown.local"; expect((await root.POST(multipart())).status).toBe(403); expect(state.writes.length).toBe(before); expect(state.sideEffects).toEqual([]);
  });
});
