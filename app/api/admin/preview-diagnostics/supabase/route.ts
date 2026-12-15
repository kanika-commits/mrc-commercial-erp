import { NextResponse } from "next/server";
import { requirePlatformOwner, platformAdminClient } from "@/lib/serverPlatform";

const PRODUCTION_PROJECT_REF = "rlaxitbdtenbnlcpeazv";
const APPROVER_COLUMNS = [
  "approved_by_employee_id",
  "approved_by_company_id",
  "approved_by_company_name",
  "approved_by_designation_id",
  "approved_by_designation_name",
  "approved_signature_profile_id",
];

function projectReference() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url) throw new Error("Supabase URL is not configured.");
  return new URL(url).hostname.split(".")[0];
}

export async function GET(request: Request) {
  try {
    if (process.env.VERCEL_ENV !== "preview") {
      return NextResponse.json({ error: "Preview diagnostics are disabled outside Preview." }, { status: 404 });
    }
    const auth = await requirePlatformOwner(request);
    if ("response" in auth) return auth.response;

    const admin = platformAdminClient();
    const projectRef = projectReference();
    const assignments = await admin.from("hr_employee_company_assignments").select("id", { count: "exact", head: true });
    const approverColumns = await admin.from("procurement_purchase_orders").select(APPROVER_COLUMNS.join(",")).limit(1);

    return NextResponse.json({
      supabase_project_reference: projectRef,
      equals_mrc_production: projectRef === PRODUCTION_PROJECT_REF,
      hr_employee_company_assignments_exists: !assignments.error,
      po_approver_snapshot_columns_exist: !approverColumns.error,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || "Preview diagnostic failed." }, { status: 500 });
  }
}
