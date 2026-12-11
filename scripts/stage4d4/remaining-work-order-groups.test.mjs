import { beforeEach, describe, expect, it, vi } from "vitest";

const state = { userId: "user-a", host: "mrc.local", writes: [] };
const rows = {
  organization_domains: [{ hostname: "mrc.local", organization_id: "org-a", status: "active", slug: "mrc" }], organizations: [{ id: "org-a", slug: "mrc", status: "active" }, { id: "org-b", slug: "b", status: "active" }], organization_memberships: [{ user_id: "user-a", organization_id: "org-a", membership_status: "active" }], user_roles: [], organization_modules: [],
  user_access_assignments: [{ user_id: "user-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a" }],
  companies: [{ id: "company-a", organization_id: "org-a", company_code: "A", status: "active" }, { id: "company-b", organization_id: "org-b", company_code: "B", status: "active" }],
  sites: [{ id: "site-a", organization_id: "org-a", company_id: "company-b", site_code: "S", status: "active" }, { id: "site-unassigned", organization_id: "org-a", company_id: null, site_code: "U", status: "active" }, { id: "site-b", organization_id: "org-b", company_id: "company-b", site_code: "B", status: "active" }],
  vendors: [{ id: "vendor-a", organization_id: "org-a" }, { id: "vendor-b", organization_id: "org-b" }], work_orders: [{ id: "wo-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", wo_number: "S/A/101" }, { id: "wo-b", organization_id: "org-b", company_id: "company-b", site_id: "site-b", wo_number: "B/B/101" }], work_order_item_masters: [{ id: "item-a", organization_id: "org-a", item_header: "A", status: "active" }, { id: "item-b", organization_id: "org-b", item_header: "B", status: "active" }],
};
function query(table) { let result = JSON.parse(JSON.stringify(rows[table] || [])); const q = { select(){return q;}, eq(k,v){result=result.filter(r=>r[k]===v);return q;}, in(k,v){result=result.filter(r=>v.includes(r[k]));return q;}, neq(k,v){result=result.filter(r=>r[k]!==v);return q;}, like(k,v){const n=String(v).replaceAll("%","");result=result.filter(r=>String(r[k]||"").startsWith(n));return q;}, order(){return q;}, limit(){return q;}, maybeSingle(){return Promise.resolve({data:result[0]||null,error:null});}, single(){return Promise.resolve({data:result[0]||{id:"created",organization_id:"org-a"},error:null});}, then(resolve,reject){return Promise.resolve({data:result,error:null}).then(resolve,reject);}, insert(payload){state.writes.push({op:"insert",table,payload});return q;}, update(payload){state.writes.push({op:"update",table,payload});return q;}, delete(){state.writes.push({op:"delete",table});return q;}, upsert(payload){state.writes.push({op:"upsert",table,payload});return q;} }; return q; }
const db = { from: query, rpc: async (name,args) => { state.writes.push({op:"rpc",name,args}); return {data:{result:"deactivated"},error:null}; } };
process.env.NEXT_PUBLIC_SUPABASE_URL="https://synthetic.invalid"; process.env.SUPABASE_SERVICE_ROLE_KEY="synthetic";
vi.mock("@supabase/supabase-js",()=>({createClient:vi.fn(()=>db)}));
vi.mock("@/lib/serverAccountAccess",()=>({loadActiveAccountContext:vi.fn(async()=>({roleCodes:[],permissions:[],organizations:["org-a"]}))}));
vi.mock("@/lib/serverPermissions",()=>({requirePermission:vi.fn(async()=>({user:{id:state.userId,email:"a@test",user_metadata:{}},permissions:[],roleCodes:[],organizations:["org-a"],companies:["company-a"],sites:["site-a"],isGlobalAccess:false}))}));
vi.mock("@/lib/serverProcurementAccess",()=>({adminClient:vi.fn(()=>db),hasGlobalProcurementAccess:vi.fn(()=>false),ITEM_MODULE:"work_order_item_masters",jsonError:(message,status)=>new Response(JSON.stringify({error:message}),{status,headers:{"content-type":"application/json"}}),text:v=>String(v??"").trim(),requireProcurementPermission:vi.fn(async()=>({user:{id:state.userId,email:"a@test",user_metadata:{}},permissions:[],roleCodes:[],organizations:["org-a"],companies:["company-a"],sites:["site-a"],isGlobalAccess:false}))}));
vi.mock("@/app/api/approvals/_shared",()=>({adminClient:vi.fn(()=>db)}));
const req=(url)=>new Request(url,{headers:{host:state.host,authorization:"Bearer synthetic"}});
beforeEach(()=>{state.userId="user-a";state.host="mrc.local";state.writes=[];});

describe("Stage 4E-4A actual handlers",()=>{
  it("scopes item masters and number suggestions to Tenant A",async()=>{
    const items=await import("../../app/api/work-orders/item-masters/route.ts"); const numbers=await import("../../app/api/work-orders/suggest-number/route.ts");
    const list=await items.GET(req("http://mrc.local/api/work-orders/item-masters")); expect((await list.json()).items.map(x=>x.id)).toEqual(["item-a"]);
    const suggestion=await numbers.GET(req("http://mrc.local/api/work-orders/suggest-number?company_id=company-a&site_id=site-a")); expect(suggestion.status).toBe(200); expect((await suggestion.json()).wo_number).toBe("S/A/102");
  });
  it("invokes successful Tenant A item-master writes with the resolved organization",async()=>{
    const items=await import("../../app/api/work-orders/item-masters/route.ts");
    const post=await items.POST(new Request("http://mrc.local",{method:"POST",headers:{host:"mrc.local",authorization:"Bearer synthetic","content-type":"application/json"},body:JSON.stringify({item_header:"New",unit:"EA",mode_of_measurement:"Each"})})); expect(post.status).toBe(201);
    const patch=await items.PATCH(new Request("http://mrc.local",{method:"PATCH",headers:{host:"mrc.local",authorization:"Bearer synthetic","content-type":"application/json"},body:JSON.stringify({id:"item-a",item_header:"Updated",unit:"EA",mode_of_measurement:"Each"})})); expect(patch.status).toBe(200);
    const del=await items.DELETE(new Request("http://mrc.local",{method:"DELETE",headers:{host:"mrc.local",authorization:"Bearer synthetic","content-type":"application/json"},body:JSON.stringify({id:"item-a"})})); expect(del.status).toBe(200);
    expect(state.writes.some(w=>w.op==="insert"&&w.payload.organization_id==="org-a")).toBe(true); expect(state.writes.some(w=>w.op==="rpc"&&w.args.p_organization_id==="org-a")).toBe(true);
  });
  it("allows an organization-level site with a different legacy company and rejects foreign sites",async()=>{
    const availability=await import("../../app/api/work-orders/pilot/availability/route.ts");
    const ok=await availability.GET(req("http://mrc.local/api/work-orders/pilot/availability?vendor_id=vendor-a&company_id=company-a&site_id=site-a&wo_type=Daily%20Wage")); expect(ok.status).toBe(200); expect((await ok.json()).available).toBe(true);
    const unassigned=await availability.GET(req("http://mrc.local/api/work-orders/pilot/availability?vendor_id=vendor-a&company_id=company-a&site_id=site-unassigned&wo_type=Daily%20Wage")); expect(unassigned.status).toBe(403);
    const foreign=await availability.GET(req("http://mrc.local/api/work-orders/pilot/availability?vendor_id=vendor-b&company_id=company-b&site_id=site-b&wo_type=Daily%20Wage")); expect(foreign.status).toBe(403);
  });
  it("fails closed for unknown host and mismatched membership without writes",async()=>{
    const items=await import("../../app/api/work-orders/item-masters/route.ts"); state.host="unknown.local"; expect((await items.POST(new Request("http://unknown.local",{method:"POST",headers:{host:"unknown.local",authorization:"Bearer synthetic","content-type":"application/json"},body:JSON.stringify({item_header:"X",unit:"u",mode_of_measurement:"m"})}))).status).toBe(403); state.host="mrc.local";state.userId="user-b"; expect((await items.DELETE(new Request("http://mrc.local",{method:"DELETE",headers:{host:"mrc.local",authorization:"Bearer synthetic","content-type":"application/json"},body:JSON.stringify({id:"item-a"})}))).status).toBe(403); expect(state.writes).toEqual([]);
  });
});
