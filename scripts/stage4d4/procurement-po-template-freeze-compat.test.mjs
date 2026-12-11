import fs from "node:fs";
import { describe, expect, it } from "vitest";

const read = (name) => fs.readFileSync(new URL(`../../supabase/migrations/${name}`, import.meta.url), "utf8");
const compat = read("20261129000498_procurement_po_template_freeze_compat.sql");
const createRpc = read("202609060002_procurement_purchase_orders_non_rfq_create_rpcs.sql");

describe("PO template freeze compatibility", () => {
  it("verifies the behavior already installed by the final draft RPC", () => {
    for (const anchor of [
      "t.organization_id = p_organization_id",
      "t.company_id = p_company_id",
      "v.readiness_status = ''ready''",
      "v_template_id, v_template_version_id, v_template_snapshot",
      "template_id, template_version_id, template_snapshot",
      "Selected Standard Terms Set is invalid for the selected company."
    ]) expect(compat).toContain(anchor);
    expect(compat).not.toContain("execute v_definition");
  });

  it("confirms 060002 already selects and persists the frozen template", () => {
    expect(createRpc).toContain("where t.organization_id = p_organization_id");
    expect(createRpc).toContain("and t.company_id = p_company_id");
    expect(createRpc).toContain("and v.readiness_status = 'ready'");
    expect(createRpc).toContain("template_id,");
    expect(createRpc).toContain("template_version_id,");
    expect(createRpc).toContain("template_snapshot,");
    expect(createRpc).toContain("v_template_snapshot,");
  });
});
