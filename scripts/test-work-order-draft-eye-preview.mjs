import fs from "node:fs";

const source = fs.readFileSync("app/work-orders/page.tsx", "utf8");

const required = [
  'href={workOrderViewHref(wo, pilotOnly)}',
  'title={String(wo.approval_status || "").toLowerCase() === "draft" && wo.creation_request_id ? "View draft" : "View"}',
  'aria-label={String(wo.approval_status || "").toLowerCase() === "draft" && wo.creation_request_id ? "View draft" : "View"}',
];

for (const fragment of required) {
  if (!source.includes(fragment)) {
    throw new Error(`Missing draft eye preview contract: ${fragment}`);
  }
}

if (!source.includes('if (approvalStatus === "draft" && wo.creation_request_id) return `/work-orders/drafts/${wo.id}`')) {
  throw new Error("Draft eye action is not limited to saved draft work orders.");
}

console.log("Work Order draft eye preview contract passed.");
