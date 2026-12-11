import { describe, expect, it, vi } from "vitest";
import fs from "node:fs";

const state = { host: "a.example.test", roleCodes: ["platform_owner"], writes: [] };
const tables = {
  organization_domains: [
    { hostname: "a.example.test", organization_id: "org-a", status: "active", slug: "a" },
    { hostname: "b.example.test", organization_id: "org-b", status: "active", slug: "b" },
  ],
  organizations: [{ id: "org-a", name: "Organization A", status: "active" }, { id: "org-b", name: "Organization B", status: "active" }],
  organization_branding: [{ organization_id: "org-a", organization_name: "A Brand", primary_color: "#112233", secondary_color: "#223344", login_tagline: "A only", logo_path: null }],
};
function query(table) { let rows = tables[table] || []; const q = { select() { return q; }, eq(k, v) { rows = rows.filter((r) => r[k] === v); return q; }, in(k, vs) { rows = rows.filter((r) => vs.includes(r[k])); return q; }, maybeSingle() { return Promise.resolve({ data: rows[0] || null, error: null }); }, then(resolve, reject) { return Promise.resolve({ data: rows, error: null }).then(resolve, reject); }, upsert(value) { state.writes.push({ table, op: "upsert", value }); return Promise.resolve({ data: null, error: null }); }, update(value) { state.writes.push({ table, op: "update", value }); return q; } }; return q; }
const db = { from: query };
vi.mock("@/lib/serverTenantBranding", () => ({ createBrandingAdmin: vi.fn(() => db), resolveCurrentOrganization: vi.fn(async () => tables.organizations[0]), TENANT_BRANDING_BUCKET: "tenant-branding-assets" }));
vi.mock("@/lib/serverPermissions", () => ({ loadPermissionContext: vi.fn(async () => ({ user: { id: "owner" }, roleCodes: state.roleCodes, permissions: [] })), requirePermission: vi.fn(async () => ({ response: new Response(JSON.stringify({ error: "Branding is not enabled for this workspace." }), { status: 403 }) })) }));
vi.mock("@/lib/auditEvent", () => ({ recordAuditEvent: vi.fn(async () => {}) }));
vi.mock("@/lib/storage/privateStorage", () => ({ createPrivateStorageAdapter: vi.fn(() => ({ createSignedReadUrl: vi.fn(async ({ key }) => `synthetic://${key}`), upload: vi.fn(async () => ({})), delete: vi.fn(async () => {}) })) }));
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic.invalid";
const request = () => new Request(`http://${state.host}/api/branding`, { headers: { host: state.host } });

describe("Stage 4F-5 public tenant branding", () => {
  it("returns only the host-resolved organization branding", async () => {
    const route = await import("../../app/api/branding/route.ts");
    const response = await route.GET(request());
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.organizationId).toBe("org-a");
    expect(body.organizationName).toBe("A Brand");
  });
  it("fails closed for an unknown host without MRC fallback", async () => {
    const route = await import("../../app/api/branding/route.ts");
    state.host = "unknown.example.test";
    const response = await route.GET(request());
    expect(response.status).toBe(404);
    expect(await response.text()).not.toContain("MRC Group");
  });
  it("keeps admin branding explicitly Platform Owner-only and organization-keyed", async () => {
    const route = await import("../../app/api/admin/branding/route.ts");
    const response = await route.GET(new Request("http://mrc.local/api/admin/branding?organization_id=org-a", { headers: { authorization: "Bearer synthetic" } }));
    expect(response.status).toBe(200);
    expect((await response.json()).organizationId).toBe("org-a");
  });
  it("requires explicit active organization selection and rejects non-owners", async () => {
    const route = await import("../../app/api/admin/branding/route.ts");
    expect((await route.GET(new Request("http://mrc.local/api/admin/branding", { headers: { authorization: "Bearer synthetic" } }))).status).toBe(400);
    expect((await route.GET(new Request("http://mrc.local/api/admin/branding?organization_id=missing", { headers: { authorization: "Bearer synthetic" } }))).status).toBe(404);
    state.roleCodes = ["super_admin"];
    expect((await route.PUT(new Request("http://mrc.local/api/admin/branding", { method: "PUT", headers: { authorization: "Bearer synthetic", "content-type": "application/json" }, body: JSON.stringify({ organization_id: "org-a", primaryColor: "#112233", secondaryColor: "#223344" }) }))).status).toBe(403);
  });
  it("writes only the explicitly selected organization", async () => {
    const route = await import("../../app/api/admin/branding/route.ts");
    state.roleCodes = ["platform_owner"]; state.writes = [];
    const response = await route.PUT(new Request("http://mrc.local/api/admin/branding", { method: "PUT", headers: { authorization: "Bearer synthetic", "content-type": "application/json" }, body: JSON.stringify({ organization_id: "org-b", organizationName: "B Brand", primaryColor: "#112233", secondaryColor: "#223344" }) }));
    expect(response.status).toBe(200);
    expect(state.writes[0]).toMatchObject({ value: { organization_id: "org-b" } });
  });
  it("keeps the branding editor neutral until an explicit organization load succeeds", () => {
    const page = fs.readFileSync(new URL("../../app/admin/branding/page.tsx", import.meta.url), "utf8");
    expect(page).toContain("const emptyBranding"); expect(page).toContain("branding?list=1"); expect(page).toContain("formReady"); expect(page).toContain("Select an organization and confirm its branding before saving."); expect(page).not.toContain("defaultTenantBranding");
  });
});
