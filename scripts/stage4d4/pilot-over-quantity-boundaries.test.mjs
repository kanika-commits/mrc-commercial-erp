import { beforeEach, describe, expect, it, vi } from "vitest";

const state = { writes: [] };
const organizations = [
  { id: "org-a", name: "Organization A", code: "A", status: "active" },
  { id: "org-b", name: "Organization B", code: "B", status: "active" },
  { id: "org-disabled", name: "Disabled", code: "D", status: "inactive" },
];
function query(table) {
  let data = table === "organizations" ? organizations.map((row) => ({ ...row })) : [];
  const q = {
    select() { return q; },
    eq(key, value) { data = data.filter((row) => row[key] === value); return q; },
    in(key, values) { data = data.filter((row) => values.includes(row[key])); return q; },
    order() { return q; },
    maybeSingle() { return Promise.resolve({ data: data[0] || null, error: null }); },
    upsert(payload) { state.writes.push({ table, op: "upsert", payload }); data = [payload]; return q; },
    single() { return Promise.resolve({ data: data[0] || null, error: null }); },
    then(resolve, reject) { return Promise.resolve({ data, error: null }).then(resolve, reject); },
  };
  return q;
}
const db = { from: query };
vi.mock("@/lib/serverPlatform", () => ({
  platformAdminClient: vi.fn(() => db),
  requirePlatformOwner: vi.fn(async () => ({ user: { id: "platform-owner" }, roleCodes: ["platform_owner"] })),
}));

const request = (body) => new Request("http://platform.local/api/platform/pilot-ra-bill-over-quantity", {
  method: "PUT",
  headers: { authorization: "Bearer synthetic", "content-type": "application/json" },
  body: JSON.stringify(body),
});
beforeEach(() => { state.writes = []; });

describe("Stage 4 Pilot over-quantity organization selection", () => {
  it("reads active Organization A and B policies through the actual Platform Owner handler", async () => {
    const route = await import("../../app/api/platform/pilot-ra-bill-over-quantity/route.ts");
    const response = await route.GET(new Request("http://platform.local/api/platform/pilot-ra-bill-over-quantity", { headers: { authorization: "Bearer synthetic" } }));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.organizations.map((row) => row.id)).toEqual(["org-a", "org-b", "org-disabled"]);
    expect(JSON.stringify(body)).toContain("Organization A");
    expect(JSON.stringify(body)).toContain("Organization B");
  });

  it("updates the explicitly selected active Organization A", async () => {
    const route = await import("../../app/api/platform/pilot-ra-bill-over-quantity/route.ts");
    const response = await route.PUT(request({ organization_id: "org-a", allowance_percent: 10 }));
    expect(response.status).toBe(200);
    expect(state.writes[0]).toMatchObject({ table: "pilot_ra_bill_over_quantity_policies", payload: { organization_id: "org-a" } });
  });

  it("rejects missing or inactive organization selection before upsert", async () => {
    const route = await import("../../app/api/platform/pilot-ra-bill-over-quantity/route.ts");
    expect((await route.PUT(request({ organization_id: "missing", allowance_percent: 10 }))).status).toBe(404);
    expect((await route.PUT(request({ organization_id: "org-disabled", allowance_percent: 10 }))).status).toBe(404);
    expect(state.writes).toEqual([]);
  });
});
