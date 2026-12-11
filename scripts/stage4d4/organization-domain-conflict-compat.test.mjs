import { describe, expect, it } from "vitest";
import fs from "node:fs";

const migration = fs.readFileSync(new URL("../../supabase/migrations/202612010001_organization_domain_conflict_compat.sql", import.meta.url), "utf8");
const route = fs.readFileSync(new URL("../../app/api/admin/create-organization/route.ts", import.meta.url), "utf8");

describe("organization hostname conflict compatibility", () => {
  it("adds a non-partial uniqueness target without removing the existing index", () => {
    expect(migration).toMatch(/^\s*--[\s\S]*?begin;/);
    expect(migration.trimEnd()).toMatch(/commit;\s*$/);
    expect(migration).toContain("create unique index if not exists organization_domains_hostname_conflict_compat_uidx");
    expect(migration).toContain("on public.organization_domains (hostname);");
    expect(migration).not.toMatch(/drop\s+(index|constraint|table)/i);
    expect(migration).not.toMatch(/\b(delete|truncate|update)\s+/i);
  });

  it("fails closed when the domain table, column, or installed RPC is absent", () => {
    expect(migration).toContain("organization_domains is required");
    expect(migration).toContain("organization_domains.hostname is required");
    expect(migration).toContain("The installed provision_organization_control_plane RPC is required");
    expect(migration).toContain("to_regprocedure(");
    expect(migration).toContain("provision_organization_control_plane(uuid,uuid,text,text,text,text,text,text,text,text,text[],text,text,text)");
    expect(migration).not.toContain("pg_get_function_identity_arguments");
  });

  it("keeps Auth compensation after an RPC failure", () => {
    expect(route).toContain("if (provisionError)");
    expect(route).toContain("adminSupabase.auth.admin.deleteUser(user.id)");
    expect(route).toContain("provision_organization_control_plane");
  });
});
