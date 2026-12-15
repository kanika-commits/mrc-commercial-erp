import assert from "node:assert/strict";
import fs from "node:fs";

const shell = fs.readFileSync("components/AppShell.tsx", "utf8");
const launcher = fs.readFileSync("app/modules/hr/page.tsx", "utf8");
const registry = fs.readFileSync("lib/navigationRegistry.ts", "utf8");
const context = fs.readFileSync("lib/labour/attendanceSystemContext.ts", "utf8");

assert.match(registry, /moduleCode: "labour_attendance"/);
assert.match(registry, /href: "\/labour\/attendance\/daily"/);
assert.match(shell, /moduleCode !== "labour_attendance" && !isLabourRouteAllowedForAttendanceSystem/);
assert.match(launcher, /card\.moduleCode !== "labour_attendance" && !isLabourRouteAllowedForAttendanceSystem/);
assert.match(shell, /hasEnabledModule\(access, "labour_attendance"\)/);
assert.match(shell, /can\(permissions, "labour_attendance", "view"\)/);
assert.match(launcher, /hasEnabledModule\(access, card\.moduleCode\)/);
assert.match(launcher, /can\(permissions, card\.moduleCode, "view"\)/);
assert.match(context, /standardOnly = value === "labour_attendance"/);

console.log("Labour Attendance navigation contract: PASS");
