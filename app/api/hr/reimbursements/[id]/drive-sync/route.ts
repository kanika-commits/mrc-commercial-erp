import { NextResponse } from "next/server";
import { syncApprovedReimbursementToDrive } from "../../_driveSync";
import { adminClient, jsonError, loadClaimForAccess, normalizeStatus, requireReimbursementPermission } from "../../_shared";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireReimbursementPermission(request, "approve");
    if ("response" in auth) return auth.response;
    const { id } = await context.params;
    const admin = adminClient();
    const result = await loadClaimForAccess(admin, auth, id);
    if ("error" in result) return jsonError(result.error || "You do not have access to this reimbursement claim.", result.status || 403);
    const { claim } = result;
    if (normalizeStatus(claim.status) !== "approved" || claim.drive_sync_status !== "failed") {
      return jsonError("Only an approved reimbursement with a failed Drive sync can be retried.", 409);
    }
    await syncApprovedReimbursementToDrive(admin, claim);
    return NextResponse.json({ reimbursement: claim });
  } catch (error: any) {
    return jsonError(error.message || "Failed to retry reimbursement Drive sync.", 500);
  }
}
