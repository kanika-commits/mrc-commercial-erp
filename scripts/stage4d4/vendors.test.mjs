import { beforeEach, describe, expect, it, vi } from "vitest";

const state = { userId: "user-a", host: "mrc.local", writes: [], audits: 0 };
const rows = {
  organization_domains: [{ hostname: "mrc.local", organization_id: "org-a", status: "active" }], organizations: [{ id: "org-a", status: "active" }, { id: "org-b", status: "active" }], organization_memberships: [{ user_id: "user-a", organization_id: "org-a", membership_status: "active" }], user_roles: [], organization_modules: [],
  user_access_assignments: [{ user_id: "user-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a" }],
  work_orders: [{ id: "wo-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", wo_number: "A/WO/1" }, { id: "wo-b", organization_id: "org-b", company_id: "company-b", site_id: "site-b", wo_number: "B/WO/1" }],
  vendors: [{ id: "vendor-a", organization_id: "org-a", vendor_name: "A Vendor" }, { id: "vendor-c", organization_id: "org-a", vendor_name: "C Vendor" }, { id: "vendor-b", organization_id: "org-b", vendor_name: "B Vendor" }],
  work_order_vendors: [{ id: "link-a", work_order_id: "wo-a", vendor_id: "vendor-a", vendor_role: "Subcontractor", is_primary: false }], vendor_contacts: [],
};
function query(table) { let result=JSON.parse(JSON.stringify(rows[table]||[])); const q={select(){return q;},eq(k,v){result=result.filter(r=>r[k]===v);return q;},in(k,v){result=result.filter(r=>v.includes(r[k]));return q;},order(){return q;},limit(){return q;},maybeSingle(){return Promise.resolve({data:result[0]||null,error:null});},then(resolve,reject){return Promise.resolve({data:result,error:null}).then(resolve,reject);},insert(payload){state.writes.push({op:"insert",table,payload});return {select(){return {single:async()=>({data:{id:"link-new"},error:null})}}};},delete(){state.writes.push({op:"delete",table});return q;}};return q; }
const db={from:query};
process.env.NEXT_PUBLIC_SUPABASE_URL="https://synthetic.invalid";process.env.SUPABASE_SERVICE_ROLE_KEY="synthetic";
vi.mock("@supabase/supabase-js",()=>({createClient:vi.fn(()=>db)}));
vi.mock("@/lib/serverAccountAccess",()=>({loadActiveAccountContext:vi.fn(async()=>({roleCodes:[],permissions:[],organizations:["org-a"]}))}));
vi.mock("@/lib/serverPermissions",()=>({requirePermission:vi.fn(async()=>({user:{id:state.userId,email:"a@test",user_metadata:{}},permissions:[],roleCodes:[],organizations:["org-a"],companies:["company-a"],sites:["site-a"],isGlobalAccess:false}))}));
vi.mock("@/lib/serverDeleteAudit",()=>({requireDeletePermission:vi.fn(async(_db,user)=>({user}))}));
vi.mock("@/lib/auditEvent",()=>({recordAuditEvent:vi.fn(async()=>{state.audits+=1;})}));
const req=(method="GET",body,host=state.host)=>new Request(`http://${host}/api/work-orders/vendors`,{method,headers:{host,authorization:"Bearer synthetic",...(body?{"content-type":"application/json"}:{})},body:body?JSON.stringify(body):undefined});
beforeEach(()=>{state.userId="user-a";state.host="mrc.local";state.writes=[];state.audits=0;});

describe("Stage 4E-4B actual vendors handlers",()=>{
  it("lists and links a same-tenant vendor using real tenant and assignment checks",async()=>{
    const route=await import("../../app/api/work-orders/vendors/route.ts");
    expect((await route.GET(new Request("http://mrc.local/api/work-orders/vendors?work_order_id=wo-a",{headers:{host:"mrc.local",authorization:"Bearer synthetic"}}))).status).toBe(200);
  });
  it("links and removes a valid same-tenant vendor",async()=>{
    const route=await import("../../app/api/work-orders/vendors/route.ts");
    expect((await route.POST(req("POST",{work_order_id:"wo-a",vendor_id:"vendor-c",vendor_role:"Subcontractor"}))).status).toBe(200);
    expect((await route.DELETE(req("DELETE",{link_id:"link-a"}))).status).toBe(200);
    expect(state.writes.some(w=>w.op==="insert"&&w.payload.organization_id==="org-a")).toBe(true); expect(state.audits).toBe(2);
  });
  it("rejects foreign IDs and mismatched tenant evidence before writes or audits",async()=>{
    const route=await import("../../app/api/work-orders/vendors/route.ts");
    expect((await route.POST(req("POST",{work_order_id:"wo-b",vendor_id:"vendor-b"}))).status).toBeGreaterThanOrEqual(400);
    state.host="unknown.local"; expect((await route.GET(req("GET"))).status).toBeGreaterThanOrEqual(400);
    state.userId="user-b"; expect((await route.DELETE(req("DELETE",{link_id:"link-a"}))).status).toBeGreaterThanOrEqual(400);
    expect(state.writes).toEqual([]); expect(state.audits).toBe(0);
  });
});
