import { describe, expect, it } from "vitest";
import fs from "node:fs";

const migration = fs.readFileSync("supabase/migrations/202611280006_harden_issue_work_order_pilot_revision.sql", "utf8");

describe("issue Work Order Pilot revision RPC security contract", () => {
  it("uses a fixed safe search path and validates organization-owned parents", () => {
    expect(migration).toContain("security definer");
    expect(migration).toContain("set search_path = pg_catalog, public");
    expect(migration).toContain("w.organization_id = r.organization_id");
    expect(migration).toContain("organization_id = v_organization_id");
  });

  it("keeps browser roles denied while retaining only the service-role path", () => {
    expect(migration).toContain("from public, anon, authenticated, service_role");
    expect(migration).toContain("grant execute on function public.issue_work_order_pilot_revision(uuid)");
    expect(migration).toContain("to service_role");
  });
});
