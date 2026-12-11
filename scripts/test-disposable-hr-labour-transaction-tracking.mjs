import assert from "node:assert/strict";
import fs from "node:fs";

const sql = fs.readFileSync("supabase/migrations/202612030002_disposable_hr_labour_transaction_tracking.sql", "utf8");
const tables = [
  "labour_attendance_periods", "labour_attendance", "labour_attendance_day_locks", "labour_wage_periods", "labour_wage_lines",
  "labour_advances", "labour_advance_recoveries", "labour_attendance_submission_versions", "labour_attendance_submission_version_rows",
  "labour_attendance_import_batches", "labour_attendance_import_rows", "labour_attendance_date_documents", "labour_overtime_requests",
  "labour_daily_submissions", "labour_daily_submission_events", "labour_daily_work_logs", "labour_photo_evidence",
];

for (const marker of [
  "is_disposable_test", "disposable_test_status", "disposable_test_run_id", "public.disposable_hr_labour_test_records",
  "run_id,organization_id,table_name,record_id", "information_schema.columns", "pg_constraint", "missing column %",
  "trg_track_disposable_hr_labour_transaction", "Refusing to replace unrelated trigger", "grant execute on function public.track_disposable_hr_labour_transaction() to service_role",
  "labour_wage_lines", "wage_period_id", "labour_advance_recoveries", "advance_id", "wage_line_id", "submission_version_id",
  "parent_table_name", "parent_fk_column", "advance and wage period organizations differ", "wage line is outside the recovery wage period",
]) assert.ok(sql.includes(marker), `missing guard/relationship marker: ${marker}`);
for (const table of tables) assert.ok(sql.includes(`'${table}'`), `target table missing: ${table}`);
assert.doesNotMatch(sql, /if to_regclass\([^\n]+\) is not null then[\s\S]*create trigger/);
assert.doesNotMatch(sql, /\b(delete|truncate)\s+/i);
assert.doesNotMatch(sql, /\bupdate\s+public\./i);
assert.match(sql, /create or replace function public\.track_disposable_hr_labour_transaction/);
assert.match(sql, /on conflict \(run_id,organization_id,table_name,record_id\) do nothing/);

const organizations = new Map([
  ["g-org", { is_disposable_test: true, disposable_test_status: "active", disposable_test_run_id: "run_RUNTIME_PAIR_20261202" }],
  ["h-org", { is_disposable_test: true, disposable_test_status: "active", disposable_test_run_id: "run_RUNTIME_PAIR_H_20261202" }],
  ["inactive-org", { is_disposable_test: true, disposable_test_status: "cleaned", disposable_test_run_id: "run_OLD" }],
  ["real-org", { is_disposable_test: false, disposable_test_status: "active", disposable_test_run_id: null }],
]);
const periods = new Map([["period-g", { organization_id: "g-org" }], ["period-h", { organization_id: "h-org" }], ["period-other", { organization_id: "real-org" }]]);
const versions = new Map([["version-g", { organization_id: "g-org" }]]);
const advances = new Map([["advance-g", { organization_id: "g-org" }]]);
const wageLines = new Map([["line-g", { wage_period_id: "period-g" }], ["line-h", { wage_period_id: "period-h" }]]);
const manifest = new Set();

function ownerFor(row) {
  if (row.table_name === "labour_wage_lines") {
    const parent = periods.get(row.wage_period_id); assert.ok(parent, "wage line requires an existing wage period");
    return { organization_id: parent.organization_id, ownership: ["parent", "labour_wage_periods", row.wage_period_id, "wage_period_id"] };
  }
  if (row.table_name === "labour_attendance_submission_version_rows") {
    const parent = versions.get(row.submission_version_id); assert.ok(parent, "submission row requires an existing version");
    return { organization_id: parent.organization_id, ownership: ["parent", "labour_attendance_submission_versions", row.submission_version_id, "submission_version_id"] };
  }
  if (row.table_name === "labour_advance_recoveries") {
    const advance = advances.get(row.advance_id); assert.ok(advance, "recovery requires an existing advance");
    const period = periods.get(row.wage_period_id); assert.ok(period, "recovery requires an existing wage period");
    assert.equal(advance.organization_id, period.organization_id, "advance and period must share organization");
    if (row.wage_line_id) assert.equal(wageLines.get(row.wage_line_id)?.wage_period_id, row.wage_period_id, "wage line must share period");
    return { organization_id: advance.organization_id, ownership: ["parent", "labour_advances", row.advance_id, "advance_id"] };
  }
  return { organization_id: row.organization_id, ownership: ["direct", "organization_id"] };
}

function track(row) {
  assert.ok(row.id, "every tracked row needs an id");
  const owner = ownerFor(row);
  const org = organizations.get(owner.organization_id);
  if (!org?.is_disposable_test || org.disposable_test_status !== "active" || !org.disposable_test_run_id) return;
  manifest.add([org.disposable_test_run_id, owner.organization_id, row.table_name, row.id].join("|"));
}

track({ id: "g-direct", table_name: "labour_attendance", organization_id: "g-org" });
track({ id: "g-line", table_name: "labour_wage_lines", wage_period_id: "period-g" });
track({ id: "g-version-row", table_name: "labour_attendance_submission_version_rows", submission_version_id: "version-g" });
track({ id: "g-recovery", table_name: "labour_advance_recoveries", advance_id: "advance-g", wage_period_id: "period-g", wage_line_id: "line-g" });
track({ id: "h-direct", table_name: "labour_attendance", organization_id: "h-org" });
track({ id: "inactive", table_name: "labour_attendance", organization_id: "inactive-org" });
track({ id: "real", table_name: "labour_attendance", organization_id: "real-org" });
track({ id: "g-direct", table_name: "labour_attendance", organization_id: "g-org" });
assert.equal(manifest.size, 5, "G/H rows are tracked once; inactive and real orgs are excluded");
assert.throws(() => track({ id: "missing", table_name: "labour_wage_lines", wage_period_id: "no-period" }));
assert.throws(() => track({ id: "bad-recovery", table_name: "labour_advance_recoveries", advance_id: "advance-g", wage_period_id: "period-h", wage_line_id: "line-h" }));
assert.throws(() => track({ id: "bad-line", table_name: "labour_advance_recoveries", advance_id: "advance-g", wage_period_id: "period-g", wage_line_id: "line-h" }));
assert.ok([...manifest].some((key) => key.startsWith("run_RUNTIME_PAIR_20261202|g-org|")));
assert.ok([...manifest].some((key) => key.startsWith("run_RUNTIME_PAIR_H_20261202|h-org|")));
assert.ok(![...manifest].some((key) => key.includes("run_OLD") || key.includes("real-org")));

console.log("Disposable HR/Labour parent-derived tracking guards and ownership model: PASS");
