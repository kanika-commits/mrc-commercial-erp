import assert from "node:assert/strict";

const rows = {
  work_orders: [
    { id: "wo-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", approval_status: "draft", delivery_snapshot: {}, letterhead_snapshot: {}, wo_number: "A-1" },
    { id: "wo-b", organization_id: "org-b", company_id: "company-b", site_id: "site-b", approval_status: "draft", delivery_snapshot: {}, letterhead_snapshot: {}, wo_number: "B-1" },
  ],
  companies: [{ id: "company-a", organization_id: "org-a", company_name: "A Company" }, { id: "company-b", organization_id: "org-b", company_name: "B Company" }],
  sites: [{ id: "site-a", organization_id: "org-a", company_id: "company-a", site_name: "A Site" }, { id: "site-b", organization_id: "org-b", company_id: "company-b", site_name: "B Site" }],
  work_order_vendors: [], work_order_items: [], vendors: [],
  work_order_documents: [
    { id: "doc-a", organization_id: "org-a", work_order_id: "wo-a", file_name: "a.pdf", file_path: "org-a/wo-a/a.pdf", file_url: null, uploaded_at: "2026-01-01" },
    { id: "doc-b", organization_id: "org-b", work_order_id: "wo-b", file_name: "b.pdf", file_path: "org-b/wo-b/b.pdf", file_url: null, uploaded_at: "2026-01-01" },
  ],
};
function query(table) {
  let result = [...(rows[table] || [])];
  const builder = {
    select() { return builder; },
    eq(field, value) { result = result.filter((row) => row[field] === value); return builder; },
    in(field, values) { result = result.filter((row) => values.includes(row[field])); return builder; },
    not() { return builder; }, order() { return builder; }, limit() { return builder; },
    maybeSingle() { return Promise.resolve({ data: result[0] || null, error: null }); },
    then(resolve, reject) { return Promise.resolve({ data: result, error: null }).then(resolve, reject); },
  };
  return builder;
}

globalThis.__stage4d2 = {
  hosts: { "mrc.local": { organizationId: "org-a", userId: "user-a" }, "tenant-b.local": { organizationId: "org-b", userId: "user-b" } },
  auth: { user: { id: "user-a", email: "a@example.test" }, permissions: [] },
  db: { from: query, storage: { from() { return { createSignedUrl(path) { globalThis.__stage4d2.signedPath = path; return Promise.resolve({ data: { signedUrl: `https://signed.test/${path}` }, error: null }); } }; } } },
};
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic.invalid";
process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic-service-role-key";
globalThis.fetch = async () => new Response(JSON.stringify({ changes: [] }), { status: 200 });

const pdfRoute = await import("../app/api/work-orders/[id]/generated-pdf/route.ts");
const documentsRoute = await import("../app/api/work-orders/documents/route.ts");
const request = (host, path = "/") => new Request(`http://${host}${path}`, { headers: { host, authorization: "Bearer synthetic" } });
const params = (id) => ({ params: Promise.resolve({ id }) });

const ownPdf = await pdfRoute.GET(request("mrc.local"), params("wo-a"));
assert.equal(ownPdf.status, 200);
assert.equal((await ownPdf.arrayBuffer()).byteLength, 4);
assert.equal(globalThis.__stage4d2.pdfOrganizationId, "org-a");

const foreignPdf = await pdfRoute.GET(request("mrc.local"), params("wo-b"));
assert.equal(foreignPdf.status, 404);
assert.doesNotMatch(await foreignPdf.text(), /B-1|org-b/);

const ownDocuments = await documentsRoute.GET(request("mrc.local", "/?work_order_id=wo-a"));
assert.equal(ownDocuments.status, 200);
const ownDocumentBody = await ownDocuments.json();
assert.deepEqual(ownDocumentBody.documents.map((doc) => doc.id), ["doc-a"]);
assert.equal(globalThis.__stage4d2.storageOrganizationId, "org-a");
assert.equal(globalThis.__stage4d2.signedPath, "org-a/wo-a/a.pdf");

const foreignDocuments = await documentsRoute.GET(request("mrc.local", "/?work_order_id=wo-b"));
assert.equal(foreignDocuments.status, 404);
assert.doesNotMatch(await foreignDocuments.text(), /doc-b|org-b|b\.pdf/);

const mismatchPdf = await pdfRoute.GET(request("tenant-b.local"), params("wo-b"));
assert.equal(mismatchPdf.status, 403);
const unknownDocuments = await documentsRoute.GET(request("unknown.local", "/?work_order_id=wo-a"));
assert.equal(unknownDocuments.status, 403);

console.log("Stage 4D-3 actual PDF/documents handler tests passed.");
