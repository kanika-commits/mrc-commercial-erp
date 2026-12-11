import { describe, expect, it, vi } from "vitest";

const rows = {
  erp_audit_logs: [
    { id: "audit-a", organization_id: "org-a", site_id: "site-a", action: "create", description: "A event", created_at: "2026-01-02T00:00:00Z", created_by_name: "A User" },
    { id: "audit-b", organization_id: "org-b", site_id: "site-b", action: "create", description: "B secret", created_at: "2026-01-03T00:00:00Z", created_by_name: "B User" },
  ],
};
function query(table) {
  let data = JSON.parse(JSON.stringify(rows[table] || []));
  const q = {
    select() { return q; },
    eq(key, value) { data = data.filter((row) => row[key] === value); return q; },
    in(key, values) { data = data.filter((row) => values.includes(row[key])); return q; },
    gte() { return q; },
    lte() { return q; },
    or() { return q; },
    order() { return q; },
    limit() { return q; },
    then(resolve, reject) { return Promise.resolve({ data, error: null }).then(resolve, reject); },
  };
  return q;
}
const db = { from: query };

vi.mock("@/lib/serverPermissions", () => ({
  requirePermission: vi.fn(async () => ({
    user: { id: "user-a", email: "a@example.test" },
    roleCodes: ["super_admin"],
    permissions: [{ module_code: "hr_audit", action_code: "view", allowed: true }],
    __trustedOrganizationId: "org-a",
  })),
}));
vi.mock("@/app/api/hr/employees/_shared", () => ({
  hrAdminClient: vi.fn(() => db),
  loadActorAssignments: vi.fn(async () => ({ companyIds: [], siteIds: ["site-a"] })),
}));

describe("Stage 4 audit read organization boundary", () => {
  it("returns only audit rows from the verified organization and assignment", async () => {
    const route = await import("../../app/api/audit/route.ts");
    const response = await route.GET(new Request("http://a.example.test/api/audit", { headers: { authorization: "Bearer synthetic", host: "a.example.test" } }));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.auditLogs.map((row) => row.id)).toEqual(["audit-a"]);
    expect(JSON.stringify(body)).not.toContain("B secret");
  });
});
