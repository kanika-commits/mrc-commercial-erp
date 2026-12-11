import { describe, expect, it, vi } from "vitest";

const tables = {
  hr_employees: [
    { id: "employee-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", employee_code: "EA-1", employee_name: "Employee A", status: "active" },
    { id: "employee-b", organization_id: "org-b", company_id: "company-b", site_id: "site-b", employee_code: "EB-1", employee_name: "Employee B", status: "active" },
  ],
  companies: [{ id: "company-a", company_name: "Company A" }, { id: "company-b", company_name: "Company B" }],
  sites: [{ id: "site-a", site_name: "Site A" }, { id: "site-b", site_name: "Site B" }],
  hr_departments: [],
  hr_designations: [],
  vendor_contacts: [{ vendor_id: "vendor-a", contact_name: "A Contact", contact_number: "111", email: "a@example.test", is_primary: true }, { vendor_id: "vendor-b", contact_name: "B Contact", contact_number: "222", email: "b@example.test", is_primary: true }],
  vendors: [
    { id: "vendor-a", organization_id: "org-a", vendor_name: "Vendor A", status: "active", gstin: "A-GST" },
    { id: "vendor-b", organization_id: "org-b", vendor_name: "Vendor B", status: "active", gstin: "B-GST" },
  ],
  vendor_audit_logs: [],
  profiles: [],
};

function query(table) {
  let rows = JSON.parse(JSON.stringify(tables[table] || []));
  const q = {
    select() { return q; },
    eq(key, value) { rows = rows.filter((row) => row[key] === value); return q; },
    neq(key, value) { rows = rows.filter((row) => row[key] !== value); return q; },
    in(key, values) { rows = rows.filter((row) => values.includes(row[key])); return q; },
    order() { return q; },
    range() { return q; },
    gte() { return q; },
    lt() { return q; },
    then(resolve, reject) { return Promise.resolve({ data: rows, error: null }).then(resolve, reject); },
  };
  return q;
}

const db = { from: query };

vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => db) }));
vi.mock("@/lib/serverPermissions", () => ({
  loadPermissionContext: vi.fn(async () => ({
    user: { id: "actor-a" },
    roleCodes: ["super_admin"],
    permissions: [],
    __trustedOrganizationId: "org-a",
  })),
  hasServerPermission: vi.fn(() => true),
}));
vi.mock("@/app/api/hr/employees/_shared", () => ({
  loadActorAssignments: vi.fn(async () => ({ companyIds: ["company-a"], siteIds: ["site-a"] })),
}));

process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic.invalid";
process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic";

describe("Stage 4 report organization boundaries", () => {
  it("employee report returns only Organization A rows and lookup values", async () => {
    const route = await import("../../app/api/reports/employees/route.ts");
    const response = await route.GET(new Request("http://a.example.test/api/reports/employees"));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.rows).toHaveLength(1);
    expect(body.rows[0].employee_name).toBe("Employee A");
    expect(JSON.stringify(body)).not.toContain("Employee B");
    expect(JSON.stringify(body)).not.toContain("Company B");
  });

  it("vendor report returns only Organization A vendors and contacts", async () => {
    const route = await import("../../app/api/reports/vendors/route.ts");
    const response = await route.GET(new Request("http://a.example.test/api/reports/vendors?columns=vendor_name,email"));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.rows).toHaveLength(1);
    expect(body.rows[0].vendor_name).toBe("Vendor A");
    expect(body.rows[0].contacts[0].email).toBe("a@example.test");
    expect(JSON.stringify(body)).not.toContain("Vendor B");
    expect(JSON.stringify(body)).not.toContain("b@example.test");
  });
});
