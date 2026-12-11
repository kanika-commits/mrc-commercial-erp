import { beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";

const seededOrganizations = [{ id: "org-local", name: "Local Test Organization", code: "LOCALTEST", status: "active", created_at: "2026-11-26T00:00:00Z" }];
const state = { roleCodes: ["platform_owner"], organizations: seededOrganizations, companiesTable: "missing", reads: [] };

function query(table) {
  let rows = table === "organizations" ? state.organizations : [];
  const filters = [];
  const q = {
    select() { return q; },
    eq(key, value) { filters.push([key, value]); rows = rows.filter((row) => row[key] === value); return q; },
    in(key, values) { filters.push([key, values]); rows = rows.filter((row) => values.includes(row[key])); return q; },
    order() { return q; },
    then(resolve, reject) {
      state.reads.push({ table, filters });
      if (table === "companies" && state.companiesTable === "missing") return Promise.resolve({ data: null, error: { code: "PGRST205", message: "Could not find the table 'public.companies' in the schema cache" } }).then(resolve, reject);
      if (table === "companies" && state.companiesTable === "error") return Promise.resolve({ data: null, error: { code: "XX000", message: "synthetic database failure" } }).then(resolve, reject);
      return Promise.resolve({ data: rows, error: null }).then(resolve, reject);
    },
  };
  return q;
}

const db = { from: query };
vi.mock("@/lib/serverPlatform", () => ({
  requirePlatformOwner: vi.fn(async () => state.roleCodes.includes("platform_owner") ? { user: { id: "platform-owner" }, roleCodes: state.roleCodes } : { response: new Response(JSON.stringify({ error: "Platform Owner access required." }), { status: 403 }) }),
}));
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => db) }));
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic.invalid";
process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic-service";

function request() { return new Request("http://localhost/api/organizations", { headers: { authorization: "Bearer synthetic" } }); }

beforeEach(() => { state.roleCodes = ["platform_owner"]; state.organizations = [...seededOrganizations]; state.companiesTable = "missing"; state.reads = []; });

describe("Platform Owner organization list", () => {
  it("returns the active seeded organization when the optional Companies module is not installed", async () => {
    const route = await import("../../app/api/organizations/route.ts");
    const response = await route.GET(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ organizations: [{ ...state.organizations[0], company_count: 0 }] });
  });

  it("rejects a tenant Super Admin before reading organizations", async () => {
    state.roleCodes = ["super_admin"];
    const route = await import("../../app/api/organizations/route.ts");
    expect((await route.GET(request())).status).toBe(403);
    expect(state.reads).toEqual([]);
  });

  it("shows an empty list only when the authorized organizations query is empty", async () => {
    state.organizations = [];
    const route = await import("../../app/api/organizations/route.ts");
    const response = await route.GET(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ organizations: [] });
  });

  it("does not hide organizations for unrelated database errors", async () => {
    state.companiesTable = "error";
    const route = await import("../../app/api/organizations/route.ts");
    expect((await route.GET(request())).status).toBe(500);
  });

  it("keeps the rendered table synchronized with the asynchronous API response", () => {
    const table = fs.readFileSync(new URL("../../app/organizations/OrganizationsTable.tsx", import.meta.url), "utf8");
    expect(table).toContain("useEffect(() => {");
    expect(table).toContain("setRows(organizations);");
    expect(table).toContain("}, [organizations]);");
  });
});
