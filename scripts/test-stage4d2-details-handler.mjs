import assert from "node:assert/strict";

const organizations = {
  "org-a": { id: "org-a", userId: "user-a" },
  "org-b": { id: "org-b", userId: "user-b" },
};
const rows = {
  user_access_assignments: [
    { user_id: "user-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a" },
    { user_id: "user-b", organization_id: "org-b", company_id: "company-b", site_id: "site-b" },
  ],
  work_orders: [
    { id: "wo-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", wo_number: "A-1" },
    { id: "wo-b", organization_id: "org-b", company_id: "company-b", site_id: "site-b", wo_number: "B-1" },
  ],
  companies: [
    { id: "company-a", organization_id: "org-a", company_name: "A Company" },
    { id: "company-b", organization_id: "org-b", company_name: "B Company" },
  ],
  sites: [
    { id: "site-a", organization_id: "org-a", site_name: "A Site" },
    { id: "site-b", organization_id: "org-b", site_name: "B Site" },
  ],
  ra_bills: [], invoices: [], payments: [], debit_notes: [], work_order_vendors: [], vendors: [],
};

function query(table) {
  let result = [...(rows[table] || [])];
  const builder = {
    select() { return builder; },
    eq(field, value) { result = result.filter((row) => row[field] === value); return builder; },
    in(field, values) { result = result.filter((row) => values.includes(row[field])); return builder; },
    not() { return builder; },
    order() { return builder; },
    maybeSingle() { return Promise.resolve({ data: result[0] || null, error: null }); },
    then(resolve, reject) { return Promise.resolve({ data: result, error: null }).then(resolve, reject); },
  };
  return builder;
}

globalThis.__stage4d2 = {
  hosts: {
    "mrc.local": { organizationId: "org-a", userId: "user-a" },
    "tenant-b.local": { organizationId: "org-b", userId: "user-b" },
  },
  auth: { user: { id: "user-a", email: "a@example.test" }, permissions: [] },
  db: { from: query },
};
globalThis.fetch = async () => new Response(JSON.stringify({ changes: [] }), { status: 200, headers: { "content-type": "application/json" } });

const { GET } = await import("../app/api/work-orders/[id]/details/route.ts");
const request = (host) => new Request(`http://${host}/api/work-orders/details`, { headers: { host, authorization: "Bearer synthetic" } });
const invoke = (host, id) => GET(request(host), { params: Promise.resolve({ id }) });

const own = await invoke("mrc.local", "wo-a");
assert.equal(own.status, 200);
assert.equal((await own.json()).work_order.id, "wo-a");

const crossTenant = await invoke("mrc.local", "wo-b");
assert.equal(crossTenant.status, 404);
assert.match(await crossTenant.text(), /not found/i);

globalThis.__stage4d2.auth = { user: { id: "user-a", email: "a@example.test" }, permissions: [] };
const mismatchedMembership = await invoke("tenant-b.local", "wo-b");
assert.equal(mismatchedMembership.status, 403);

const missingTenant = await invoke("unknown.local", "wo-a");
assert.equal(missingTenant.status, 403);

console.log("Stage 4D-2 actual details GET handler tests passed.");
