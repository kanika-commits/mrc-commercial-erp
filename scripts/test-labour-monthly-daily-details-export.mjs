import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";

const exportSource = fs.readFileSync("lib/labour/attendanceExport.ts", "utf8");
const approvalsRoute = fs.readFileSync("app/api/labour/approvals/export/route.ts", "utf8");
const approvalsSource = fs.readFileSync("app/api/labour/approvals/route.ts", "utf8");

assert.match(exportSource, /addWorksheet\("Daily Labour Details"\)/, "the monthly export adds the requested details sheet");
assert.match(exportSource, /Period Totals/, "daily details include period totals");
assert.match(exportSource, /const personHeaders = \["Labour Code", "Contractor Name", "Labour Name", "Daily Wage Rate"\]/, "daily details use the requested identifying-column order");
assert.match(exportSource, /rateByDate/, "daily details preserve rate changes by attendance date");
assert.match(exportSource, /contractor_name\)\.localeCompare[\s\S]+labour_name\)\.localeCompare[\s\S]+labour_code\)\.localeCompare/, "daily detail rows sort by contractor, then labour name and code");
assert.match(exportSource, /mergeCells\(dailyGroupHeader\.number/, "daily details use grouped date headers");
assert.match(exportSource, /dailyRowsByPerson\.reduce/, "daily details include totals from displayed rows");
assert.match(approvalsRoute, /labourMonthlyAttendanceXlsx\(context, result\.rows, result\.daily_rows\)/, "the export route passes filtered daily rows to Excel");
assert.match(approvalsSource, /daily_rows: dailyRows/, "the monthly loader exposes daily rows separately from the existing summary rows");
assert.match(approvalsSource, /overtime_hours: Math\.round\(\(item\.ot_minutes \/ 60\) \* 100\) \/ 100/, "daily overtime is sourced from persisted attendance minutes");
assert.match(approvalsSource, /bonus_hours: Math\.round\(\(item\.bonus_minutes \/ 60\) \* 100\) \/ 100/, "daily bonus is sourced from persisted attendance minutes");

const workbookCheck = String.raw`
  import assert from "node:assert/strict";
  import ExcelJS from "exceljs";
  import { labourMonthlyAttendanceXlsx } from "./lib/labour/attendanceExport.ts";

  const buffer = await labourMonthlyAttendanceXlsx({
    company_name: "Example Company",
    site_name: "North Site",
    month: "2026-09",
    days: 30,
    contractor_filter: "All Contractors",
  }, [{
    labour_name: "Asha Worker",
    labour_code: "LAB-007",
    contractor_name: "Example Contractor",
    category: "Mason",
    days: { "1": "P" },
    present_days: 1,
    absent_days: 0,
    half_days: 0,
    ot_hours: 2,
    bonus_hours: 0.5,
    attendance_wage: 1000,
    ot_amount: 125,
    bonus_amount: 31.25,
    total_earned: 1156.25,
  }], [{
    attendance_date: "2026-09-01",
    labour_code: "LAB-007",
    labour_name: "Asha Worker",
    contractor_name: "Example Contractor",
    overtime_hours: 2,
    bonus_hours: 0.5,
    daily_rate: 500,
  }, {
    attendance_date: "2026-09-02",
    labour_code: "LAB-007",
    labour_name: "Asha Worker",
    contractor_name: "Example Contractor",
    overtime_hours: 0,
    bonus_hours: 1,
    daily_rate: 600,
  }]);

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(Buffer.from(buffer));
  const existing = workbook.getWorksheet("Monthly Attendance");
  const daily = workbook.getWorksheet("Daily Labour Details");
  assert.ok(existing, "existing monthly report sheet remains present");
  assert.ok(daily, "daily details sheet is present");
  assert.equal(daily.getRow(12).getCell(1).value, "Labour Code");
  assert.equal(daily.getRow(12).getCell(5).value.toISOString(), "2026-09-01T00:00:00.000Z");
  assert.equal(daily.getRow(13).getCell(5).value, "Overtime Hours");
  assert.equal(daily.getRow(13).getCell(6).value, "Bonus Hours");
  assert.equal(daily.getRow(14).getCell(1).value, "LAB-007");
  assert.equal(daily.getRow(14).getCell(2).value, "Example Contractor");
  assert.equal(daily.getRow(14).getCell(3).value, "Asha Worker");
  assert.equal(daily.getRow(14).getCell(4).value, "₹500 (01/09/2026)\n₹600 (02/09/2026)");
  assert.equal(daily.getRow(14).getCell(5).value, 2);
  assert.equal(daily.getRow(14).getCell(6).value, 0.5);
  assert.equal(daily.getRow(14).getCell(7).value, 0);
  assert.equal(daily.getRow(14).getCell(8).value, 1);
  assert.equal(daily.getRow(14).getCell(65).value, 2);
  assert.equal(daily.getRow(14).getCell(66).value, 1.5);
  assert.equal(daily.getRow(15).getCell(3).value, "Totals");
  assert.equal(daily.getRow(15).getCell(65).value, 2);
  assert.equal(daily.getRow(15).getCell(66).value, 1.5);
  const groupedBuffer = await labourMonthlyAttendanceXlsx({ company_name: "Example Company", site_name: "North Site", month: "2026-09", days: 2 }, [], [
    { attendance_date: "2026-09-01", labour_code: "Z-001", labour_name: "Zed Worker", contractor_name: "Alpha Contractor", overtime_hours: 0, bonus_hours: 0, daily_rate: 500 },
    { attendance_date: "2026-09-01", labour_code: "A-002", labour_name: "Asha Worker", contractor_name: "Alpha Contractor", overtime_hours: 0, bonus_hours: 0, daily_rate: 500 },
    { attendance_date: "2026-09-01", labour_code: "B-001", labour_name: "B Worker", contractor_name: "Beta Contractor", overtime_hours: 0, bonus_hours: 0, daily_rate: 600 },
  ]);
  const groupedWorkbook = new ExcelJS.Workbook();
  await groupedWorkbook.xlsx.load(Buffer.from(groupedBuffer));
  const groupedDaily = groupedWorkbook.getWorksheet("Daily Labour Details");
  assert.deepEqual([groupedDaily.getRow(14).getCell(2).value, groupedDaily.getRow(15).getCell(2).value, groupedDaily.getRow(16).getCell(2).value], ["Alpha Contractor", "Alpha Contractor", "Beta Contractor"]);
  assert.deepEqual([groupedDaily.getRow(14).getCell(3).value, groupedDaily.getRow(15).getCell(3).value, groupedDaily.getRow(16).getCell(3).value], ["Asha Worker", "Zed Worker", "B Worker"]);
`;
execFileSync(process.execPath, ["--experimental-strip-types", "--input-type=module", "-e", workbookCheck], { stdio: "pipe" });

console.log("Labour monthly daily details export passed.");
