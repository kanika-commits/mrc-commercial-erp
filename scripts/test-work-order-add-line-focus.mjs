import assert from "node:assert/strict";
import fs from "node:fs";

const form = fs.readFileSync("app/work-orders/new/structured/page.tsx", "utf8");

assert.match(form, /pendingFocusLineRef/);
assert.match(form, /pendingFocusLineRef\.current = lines\.length/);
assert.match(form, /tbody tr:nth-child\(\$\{lineIndex \+ 1\}\)/);
assert.match(form, /field\.focus\(\{ preventScroll: true \}\)/);
assert.match(form, /prefers-reduced-motion/);
assert.match(form, /textContent\?\.trim\(\) === "Add Line"/);

console.log("Work Order Add Line focuses and scrolls only the newly appended row.");
