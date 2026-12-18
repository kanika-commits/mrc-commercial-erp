import assert from "node:assert/strict";
import fs from "node:fs";

const sql = fs.readFileSync("supabase/migrations/202612180001_company_assignment_snapshot_compat_scoped.sql", "utf8");
assert.doesNotMatch(sql, /e\.user_id\s*=/, "Scoped compatibility RPC must not use hr_employees.user_id");
assert.match(sql, /hr_employee_user_links/, "Approver lookup must prefer explicit organization-scoped links");
assert.match(sql, /organization_memberships/, "Email fallback must require active organization membership");
assert.match(sql, /e\.organization_id\s*=\s*p_organization_id/, "Employee resolution must be organization-scoped");
assert.match(sql, /a\.company_id\s*=\s*v_po\.company_id/, "Approval assignment must remain company-scoped");
assert.match(sql, /effective_from|effective_to/, "Approval assignment must remain date-scoped");
assert.match(sql, /transition_procurement_purchase_order_legacy_atomic/, "Legacy transition delegation must remain intact");
assert.match(sql, /p_freeze_projection/, "Freeze projection logic must remain present");
console.log("PASS: scoped Company Assignment compatibility preserves freeze, delegation, assignment and tenant checks");
