import fs from "node:fs";

const page = fs.readFileSync("app/purchase/requisitions/configuration/page.tsx", "utf8");

for (const token of [
  "policiesExpanded",
  "aria-expanded={policiesExpanded}",
  "policyCompanySearch",
  "policySiteSearch",
  "filteredPolicies",
  "setPolicyCompanySearch(\"\")",
  "setPolicySiteSearch(\"\")",
  "setCompanyIds([row.company_id])",
  "setSiteIds([row.site_id])",
  "row.layer_count",
]) {
  if (!page.includes(token)) throw new Error(`policy list regression guard missing: ${token}`);
}
if (!page.includes('useState(false)')) throw new Error("policy list should start collapsed");

const filterExpression = '(!companyQuery || String(row.company_name || "").toLowerCase().includes(companyQuery)) && (!siteQuery || String(row.site_name || "").toLowerCase().includes(siteQuery))';
if (!page.includes(filterExpression)) throw new Error("company and site filters are not combined with AND semantics");

console.log("Indent policy list control regression checks passed.");
