import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(new URL("../..", import.meta.url).pathname);
const sql = fs.readFileSync(path.join(root, "supabase/test-bootstrap/clone-platform-owner-recovery.sql.template"), "utf8");
const preflight = fs.readFileSync(path.join(root, "supabase/test-bootstrap/clone-platform-owner-recovery-preflight.sql"), "utf8");
const docs = fs.readFileSync(path.join(root, "docs/clone-platform-owner-recovery.md"), "utf8");

describe("populated clone Platform Owner recovery package", () => {
  it("is explicitly scoped and does not provision tenant data", () => {
    expect(sql).toContain("kcuksdrqyfpklgiepwsd");
    expect(sql).toContain("fa23140f-0d8c-47aa-aedb-569e2d813c6c");
    expect(sql).toContain("organization_id)\n    values (v_target_user, v_role_id, null)");
    expect(sql).toContain("v_existing boolean");
    expect(sql).toContain("select exists (");
    expect(sql).toContain("jsonb_build_object('already_assigned', v_existing)");
    expect(sql).toContain("where v_audit_count = 0");
    expect(sql).toContain("id = v_role_id");
    expect(sql).not.toContain("order by id");
    expect(sql).not.toContain("provision_organization_control_plane");
    expect(sql).not.toContain("insert into public.organizations");
    expect(sql).not.toContain("organization_modules");
    expect(sql).not.toContain("organization_memberships");
  });

  it("requires an existing Auth user, active profile, global role, Vault, and storage", () => {
    for (const marker of ["auth.users", "profiles", "organization_storage_configurations", "pg_namespace", "platform_owner", "current_user <> 'postgres'"]) {
      expect(sql).toContain(marker);
    }
    expect(preflight).toContain("to_regnamespace('vault')");
    expect(preflight).toContain("store_organization_google_oauth_credential");
  });

  it("keeps rollback and readiness restrictions documented", () => {
    expect(sql).toContain("-- COMMIT;");
    expect(docs).toContain("NOT READY");
    expect(docs).toContain("ROLLBACK");
    expect(docs).toContain("authenticated clone admin path");
  });

  it("records the pre-insert assignment state for both recovery paths", () => {
    const captured = sql.indexOf("select exists (");
    const roleInsert = sql.indexOf("insert into public.user_roles");
    const auditInsert = sql.indexOf("insert into public.erp_audit_logs");
    expect(captured).toBeGreaterThan(-1);
    expect(roleInsert).toBeGreaterThan(captured);
    expect(auditInsert).toBeGreaterThan(roleInsert);
    expect(sql).toContain("if not v_existing then");
    expect(sql).toContain("jsonb_build_object('already_assigned', v_existing)");
    expect(sql).toContain("where v_audit_count = 0");
    expect(sql).toContain("if v_audit_count > 1 then");
  });
});
