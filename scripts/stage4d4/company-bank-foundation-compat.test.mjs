import { describe, expect, it } from "vitest";
import fs from "node:fs";

const file = "supabase/migrations/202612010004_company_bank_accounts_foundation_compat.sql";
const sql = fs.readFileSync(file, "utf8");
const collectionRoute = fs.readFileSync("app/api/company-bank-accounts/route.ts", "utf8");
const detailRoute = fs.readFileSync("app/api/company-bank-accounts/[id]/route.ts", "utf8");
const readiness = fs.readFileSync("lib/platformModuleReadiness.ts", "utf8");

describe("company bank account foundation compatibility contract", () => {
  it("creates the route-backed schema and organization/company ownership constraints", () => {
    for (const token of [
      "create table if not exists public.company_bank_accounts",
      "organization_id uuid not null",
      "company_id uuid not null",
      "company_bank_accounts_organization_fk",
      "company_bank_accounts_company_organization_fk",
      "references public.companies(id, organization_id)",
      "company_bank_accounts_organization_idx",
      "company_bank_accounts_company_idx",
    ]) expect(sql).toContain(token);
  });

  it("is server-only and does not seed access or assignments", () => {
    expect(sql).toMatch(/alter table public\.company_bank_accounts enable row level security/i);
    expect(sql).toMatch(/revoke all on table public\.company_bank_accounts from public, anon, authenticated/i);
    expect(sql).toMatch(/grant all on table public\.company_bank_accounts to service_role/i);
    expect(sql).not.toMatch(/insert into public\.(erp_modules|role_permissions|user_permissions|organization_modules)/i);
    expect(sql).not.toMatch(/grant .* to (public|anon|authenticated)/i);
  });

  it("fails closed on missing parent foundations and is transactional", () => {
    expect(sql).toMatch(/\bbegin;\s*$/m);
    expect(sql.trimEnd().endsWith("commit;")).toBe(true);
    expect(sql).toMatch(/organizations and companies are required/i);
    expect(sql).toMatch(/fail closed/i);
  });

  it("keeps every bank-account mutation explicitly organization-scoped", () => {
    expect(collectionRoute).toMatch(/\.eq\("company_id", companyId\)\s*\.eq\("organization_id", company\.organization_id\)/s);
    expect(detailRoute).toMatch(/\.eq\("company_id", companyId\)\s*\.eq\("organization_id", company\.organization_id\)/s);
    expect(detailRoute).toMatch(/\.eq\("id", id\)\s*\.eq\("organization_id", existingAccount\.organization_id\)/s);
    expect(detailRoute).toMatch(/\.eq\("id", id\)\s*\.eq\("organization_id", account\.organization_id\)/s);
  });

  it("does not retain the obsolete missing-schema blocker after foundation application", () => {
    expect(readiness).toContain("Bank-account schema and organization/company ownership constraints are reported applied");
    expect(readiness).toContain("authenticated create/edit/delete and Org A/Org B denial still require runtime verification");
    expect(readiness).not.toContain("company_bank_accounts: \"Missing bank-account schema");
  });
});
