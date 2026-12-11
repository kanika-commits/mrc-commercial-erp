import { describe, expect, it } from "vitest";
import fs from "node:fs";

const migration = fs.readFileSync("supabase/migrations/202612010018_labour_rpc_organization_wrappers_compat.sql", "utf8");
const manageWorkMigration = fs.readFileSync("supabase/migrations/202611270001_labour_manage_work_atomic.sql", "utf8");
const transferSecurityMigration = fs.readFileSync("supabase/migrations/202611270002_harden_labour_transfer_overloads.sql", "utf8");

describe("Labour service-role RPC organization wrappers", () => {
  it("requires organization arguments and validates parent/child ownership", () => {
    expect(migration).toContain("p_organization_id uuid");
    expect(migration).toContain("organization_id = p_organization_id");
    expect(migration).toContain("Wage line references are outside the verified organization.");
    expect(migration).toContain("One or more labourers are outside the verified organization.");
    expect(migration).toContain("One or more attendance periods are outside the verified organization.");
  });

  it("revokes the unscoped legacy entry points and grants only scoped wrappers", () => {
    expect(migration).toContain("revoke all on function public.replace_labour_wage_lines_unscoped_legacy");
    expect(migration).toContain("revoke all on function public.bulk_update_labour_daily_rates_atomic_unscoped_legacy");
    expect(migration).toContain("grant execute on function public.replace_labour_wage_lines(uuid, uuid");
    expect(migration).toContain("grant execute on function public.bulk_update_labour_daily_rates_atomic(uuid, uuid[]");
  });

  it("defines the combined Manage Work mutation as a server-only, organization-bound transaction", () => {
    expect(manageWorkMigration).toContain("create or replace function public.save_labour_manage_work_atomic(");
    expect(manageWorkMigration).toContain("status <> 'deleted'");
    expect(manageWorkMigration).toContain("status <> 'active'");
    expect(manageWorkMigration).toContain("where id = p_work_order_id and organization_id = p_organization_id");
    expect(manageWorkMigration).toContain("where id = p_manpower_work_order_id and organization_id = p_organization_id");
    expect(manageWorkMigration).toContain("set search_path = public, pg_temp");
    expect(manageWorkMigration).toContain("revoke all on function public.save_labour_manage_work_atomic");
    expect(manageWorkMigration).toContain("grant execute on function public.save_labour_manage_work_atomic");
  });

  it("closes both transfer overloads to browser roles and preserves server execution", () => {
    const legacy = `transfer_labour_deployment(
  uuid, uuid, uuid, uuid, uuid, uuid,
  text, text, text, numeric, date, date, text, uuid, text, text
)`;
    const current = `transfer_labour_deployment(
  uuid, uuid, uuid, uuid, uuid, uuid, uuid,
  text, text, text, text, numeric, date, date, text, uuid, text, text
)`;
    expect(transferSecurityMigration).toContain("alter function public." + legacy);
    expect(transferSecurityMigration).toContain("alter function public." + current);
    expect(transferSecurityMigration.match(/revoke all on function public\.transfer_labour_deployment/g)).toHaveLength(2);
    expect(transferSecurityMigration.match(/grant execute on function public\.transfer_labour_deployment/g)).toHaveLength(2);
    expect(transferSecurityMigration.match(/set search_path = public, pg_temp/g)).toHaveLength(2);
    expect(transferSecurityMigration).toContain("from public, anon, authenticated");
    expect(transferSecurityMigration).toContain("to service_role");
  });
});
