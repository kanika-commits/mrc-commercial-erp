import fs from "node:fs";

const source = fs.readFileSync("lib/serverProcurementAccess.ts", "utf8");
if (!source.includes('context?.roleCodes?.includes("platform_owner")')) throw new Error("Platform Owner scope rule missing");
if (!source.includes("applyOrganizationAccess")) throw new Error("organization scope helper missing");
if (!source.includes("must not be reduced to")) throw new Error("scope rationale missing");
console.log("Platform Owner procurement scope: PASS");
