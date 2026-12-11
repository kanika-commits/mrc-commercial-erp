import fs from "node:fs";
const sql = fs.readFileSync("supabase/migrations/202612070016_fix_material_issue_finalize_alias.sql", "utf8");
if (!sql.includes("join public.procurement_inventory_balances ib")) throw new Error("aliased balance join missing");
if (!sql.includes("order by ib.id, ii.id") || !sql.includes("for update of ib")) throw new Error("ambiguous lock/order alias remains");
if (sql.includes("join public.procurement_inventory_balances b") || sql.includes("order by b.id")) throw new Error("old ambiguous alias remains");
console.log("Material Issue finalize alias fix: PASS");
