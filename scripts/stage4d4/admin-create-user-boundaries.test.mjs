import { beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";

const state = { writes: [], roleCodes: ["super_admin"], createdUsers: 0 };
const tables = {
  user_access_assignments: [{ user_id: "actor-a", organization_id: "org-a", company_id: null, site_id: null }],
  roles: [{ id: "role-member", role_code: "member", organization_id: "org-a" }, { id: "role-owner", role_code: "platform_owner", organization_id: null }],
  companies: [{ id: "company-a", organization_id: "org-a" }, { id: "company-b", organization_id: "org-b" }],
  sites: [{ id: "site-a", organization_id: "org-a", company_id: null }, { id: "site-b", organization_id: "org-b", company_id: "company-b" }],
  hr_employees: [{ id: "employee-a", organization_id: "org-a", company_id: null, site_id: "site-a", employee_code: "EA-1", employee_name: "Employee A", user_id: null, status: "active" }],
  profiles: [],
  user_roles: [],
};

function clone(value) { return JSON.parse(JSON.stringify(value)); }
function query(table) {
  let rows = clone(tables[table] || []);
  const filters = [];
  const q = {
    select() { return q; },
    eq(key, value) { filters.push([key, value]); rows = rows.filter((row) => row[key] === value); return q; },
    in(key, values) { filters.push([key, values]); rows = rows.filter((row) => values.includes(row[key])); return q; },
    neq(key, value) { filters.push([key, { neq: value }]); rows = rows.filter((row) => row[key] !== value); return q; },
    limit() { return q; },
    order() { return q; },
    maybeSingle() { return Promise.resolve({ data: rows[0] || null, error: null }); },
    then(resolve, reject) { return Promise.resolve({ data: rows, error: null }).then(resolve, reject); },
    insert(payload) { state.writes.push({ table, op: "insert", payload }); return q; },
    upsert(payload) { state.writes.push({ table, op: "upsert", payload }); return q; },
    update(payload) { state.writes.push({ table, op: "update", filters, payload }); return q; },
    delete() { state.writes.push({ table, op: "delete", filters }); return q; },
  };
  return q;
}

const db = {
  from: query,
  auth: {
    admin: {
      listUsers: vi.fn(async () => ({ data: { users: [] }, error: null })),
      createUser: vi.fn(async () => ({ data: { user: { id: `user-${++state.createdUsers}`, email: "new@example.test" } }, error: null })),
    },
  },
};

vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => db) }));
vi.mock("@/lib/serverPermissions", () => ({
  requirePermission: vi.fn(async () => ({
    user: { id: "actor-a", email: "actor@example.test" },
    roleCodes: state.roleCodes,
    permissions: [{ module_code: "users", action_code: "add", allowed: true }],
  })),
}));
vi.mock("@/lib/auditEvent", () => ({ recordAuditEvent: vi.fn(async () => {}) }));

process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic.invalid";
process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic-service";

const request = (body) => new Request("http://a.example.test/api/admin/create-user", {
  method: "POST",
  headers: { authorization: "Bearer synthetic", host: "a.example.test", "content-type": "application/json" },
  body: JSON.stringify(body),
});
const payload = (roleId = "role-member", siteId = "site-a") => ({
  full_name: "New User",
  email: "new@example.test",
  password: "synthetic-password",
  role_ids: [roleId],
  organization_ids: ["org-a"],
  company_ids: [],
  site_ids: [siteId],
  linked_employee_id: "employee-a",
});

beforeEach(() => {
  state.writes = [];
  state.roleCodes = ["super_admin"];
  state.createdUsers = 0;
  db.auth.admin.createUser.mockClear();
});

describe("Stage 4 admin create-user organization boundaries", () => {
  it("creates a same-tenant user and writes only Organization A assignments", async () => {
    const route = await import("../../app/api/admin/create-user/route.ts");
    const response = await route.POST(request(payload()));
    expect(response.status).toBe(200);
    const accessInsert = state.writes.find((write) => write.table === "user_access_assignments" && write.op === "insert");
    expect(accessInsert.payload).toEqual(expect.arrayContaining([
      expect.objectContaining({ organization_id: "org-a", site_id: "site-a" }),
    ]));
    expect(accessInsert.payload.some((row) => row.organization_id === "org-b")).toBe(false);
    const membership = state.writes.find((write) => write.table === "organization_memberships" && write.op === "upsert");
    expect(membership.payload).toEqual(expect.arrayContaining([
      expect.objectContaining({ organization_id: "org-a", membership_status: "active", membership_type: "member" }),
    ]));
  });

  it("creates a Phase 1 tenant user without requiring an HR employee link", async () => {
    const route = await import("../../app/api/admin/create-user/route.ts");
    const body = payload();
    delete body.linked_employee_id;
    const response = await route.POST(request(body));
    expect(response.status).toBe(200);
    expect(state.writes.some((write) => write.table === "hr_employees")).toBe(false);
    const page = fs.readFileSync(new URL("../../app/admin/users/new/page.tsx", import.meta.url), "utf8");
    expect(page).not.toContain('throw new Error("Select a linked employee.")');
    expect(page).toContain("linked_employee_id: linkedEmployeeId || null");
  });

  it("rejects a foreign site before auth-user creation or database writes", async () => {
    const route = await import("../../app/api/admin/create-user/route.ts");
    const response = await route.POST(request(payload("role-member", "site-b")));
    expect(response.status).toBe(403);
    expect(db.auth.admin.createUser).not.toHaveBeenCalled();
    expect(state.writes).toHaveLength(0);
  });

  it("rejects Platform Owner assignment before provisioning", async () => {
    const route = await import("../../app/api/admin/create-user/route.ts");
    const response = await route.POST(request(payload("role-owner")));
    expect(response.status).toBe(403);
    expect(db.auth.admin.createUser).not.toHaveBeenCalled();
    expect(state.writes).toHaveLength(0);
  });
});
