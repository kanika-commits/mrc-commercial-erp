import { describe, expect, it } from "vitest";
import fs from "node:fs";

const migration = fs.readFileSync("supabase/migrations/202611280005_work_order_pilot_revision_ownership_hardening.sql", "utf8");
const routeFiles = [
  "app/api/work-orders/[id]/revisions/route.ts",
  "app/api/work-orders/[id]/revisions/[revisionId]/route.ts",
  "app/api/work-orders/[id]/revisions/[revisionId]/preview/route.ts",
  "app/api/work-orders/pilot-ra-bills/route.ts",
  "app/api/work-orders/pilot-ra-bills/[id]/preview/route.ts",
];

describe("Pilot Work Order revision ownership contract", () => {
  it("requires the scoped approval migration and fails closed on incompatible data", () => {
    expect(migration).toContain("202611260005");
    expect(migration).toContain("to_regprocedure('public.approve_work_order_pilot_revision(uuid)')");
    expect(migration).toContain("invalid organization or Work Order ownership pair");
    expect(migration).toContain("mismatched revision organization");
    expect(migration).toContain("cross-organization predecessor reference");
    expect(migration).toContain("begin;");
    expect(migration).toContain("commit;");
  });

  it("enforces organization ownership for revisions and artifacts", () => {
    for (const constraint of [
      "work_order_pilot_revisions_organization_fk",
      "work_order_pilot_revisions_work_order_org_fk",
      "work_order_pilot_revisions_predecessor_org_fk",
      "work_order_pilot_revision_artifacts_organization_fk",
      "work_order_pilot_revision_artifacts_revision_org_fk",
    ]) expect(migration).toContain(constraint);
    expect(migration).toContain("work_order_pilot_revisions (id, organization_id)");
    expect(migration).toContain("references public.work_orders (id, organization_id)");
  });

  it("keeps revision tables browser-inaccessible and approval server-only", () => {
    for (const table of ["work_order_pilot_revisions", "work_order_pilot_revision_items", "work_order_pilot_revision_artifacts"]) {
      expect(migration).toContain(`alter table public.${table} enable row level security`);
    }
    expect(migration).toContain("from public, anon, authenticated");
    expect(migration).toContain("to service_role");
    expect(migration).toContain("grant execute on function public.approve_work_order_pilot_revision(uuid, uuid)");
  });

  it("keeps every revision lookup tied to the resolved organization", () => {
    const sources = routeFiles.map((file) => fs.readFileSync(file, "utf8"));
    expect(sources[0]).toContain('eq("organization_id", loaded.tenant.organizationId)');
    expect(sources[1]).toContain('eq("organization_id", found.tenant.organizationId)');
    expect(sources[2]).toContain('eq("organization_id", scopedOrder.tenant.organizationId)');
    expect(sources[3]).toContain('eq("organization_id", order.organization_id)');
    expect(sources[4]).toContain('eq("organization_id", bill.organization_id)');
  });

  it("uses only the organization-scoped approval RPC after the tenant lookup", () => {
    const route = fs.readFileSync("app/api/work-orders/[id]/revisions/[revisionId]/route.ts", "utf8");
    expect(route).toContain('rpc("approve_work_order_pilot_revision", { p_revision_id: revisionId, p_organization_id: found.tenant.organizationId })');
    expect(route).not.toContain('rpc("approve_work_order_pilot_revision", { p_revision_id: revisionId })');
    expect(route.indexOf("load(id, revisionId, auth, request)")).toBeLessThan(route.indexOf('rpc("approve_work_order_pilot_revision"'));
  });

  it("does not expose the legacy one-argument approval RPC through application routes", () => {
    const sources = routeFiles.map((file) => fs.readFileSync(file, "utf8")).join("\n");
    expect(sources).not.toMatch(/approve_work_order_pilot_revision\s*\([^,)]*\)/);
  });
});
