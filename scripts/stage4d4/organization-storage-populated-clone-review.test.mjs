import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(new URL("../..", import.meta.url).pathname);
const preflight = fs.readFileSync(path.join(root, "supabase/test-bootstrap/organization-storage-populated-clone-preflight.sql"), "utf8");
const review = fs.readFileSync(path.join(root, "docs/organization-storage-populated-clone-review.md"), "utf8");

describe("populated clone organization-storage review", () => {
  it("is read-only and checks the full prerequisite surface", () => {
    expect(preflight.match(/\bselect\b/gi)?.length).toBeGreaterThan(0);
    expect(preflight.match(/\bunion all\b/gi)?.length).toBeGreaterThan(10);
    expect(preflight).toContain("contract_area");
    expect(preflight).toContain("current_database()::text");
    for (const section of ["target", "column", "table", "rls", "index", "constraint", "policy", "table-grant", "rpc-signature", "rpc-security", "rpc-owner", "rpc-grant", "vault", "MRCG-row"]) {
      expect(preflight).toContain(`'${section}'`);
    }
    expect(preflight).toContain("kcuksdrqyfpklgiepwsd");
    expect(preflight).toContain("pg_constraint");
    expect(preflight).toContain("pg_policies");
    expect(preflight).toContain("has_function_privilege");
    expect(preflight).toContain("to_regnamespace('vault')");
    expect(preflight).toContain("202611270010");
    expect(preflight).toContain("MISMATCH");
    expect(preflight).toContain("expected_constraints(conname,expected,source_migration)");
    expect(preflight).toContain("regexp_replace(pg_get_constraintdef(c.oid)");
    expect(preflight).toContain("c.conrelid='public.organization_storage_configurations'::regclass");
    expect(preflight).toContain("constraint-catalog");
    expect(preflight).toContain("evidence-only catalog detail");
    expect(preflight).not.toContain("case when c.contype='c' then 'NOT VERIFIED'");
    expect(preflight).toContain("pg_get_constraintdef(c.oid)");
    expect(preflight).toContain("mrcg as (select");
    expect(preflight).toContain("oauth_session_hash");
    expect(preflight).not.toContain("right join lateral");
    expect(preflight).toContain("left join mrcg r on true");
    expect(preflight).toContain("pg_get_constraintdef(c.oid)");
    expect(preflight).not.toContain("pg_get_constraintdef(oid)");
    expect(preflight).toContain("pg_get_userbyid(p.proowner)='postgres'");
    expect(preflight).toContain("approved clone-only owner baseline");
    expect(preflight).toContain("begin_organization_drive_oauth(uuid,uuid,text,text,timestamp with time zone)");
    expect(preflight).not.toContain("begin_organization_drive_oauth(uuid,uuid,text,text,timestamptz)");
    expect(preflight).not.toContain("on true row_state");
    const sqlBody = preflight.replace(/--[^\n]*/g, "");
    expect(sqlBody).not.toMatch(/\b(insert\s+into|update\s+public|delete\s+from|alter\s+table|create\s+(table|index|or\s+replace\s+function)|grant\s+|revoke\s+)/i);
    expect(sqlBody).not.toMatch(/(^|;)\s*select\b[\s\S]*;\s*select\b/i);
  });

  it("keeps the populated-clone decision fail-closed", () => {
    expect(review).toContain("NOT READY");
    expect(review).toContain("Do not prepare or apply a repair migration yet");
    expect(review).toContain("preserve all three rows");
    expect(review).toContain("refuse incompatible existing objects");
  });
});
