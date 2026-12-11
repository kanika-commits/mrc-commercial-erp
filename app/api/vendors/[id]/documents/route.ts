import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { recordAuditEvent } from "@/lib/auditEvent";
import { createPrivateStorageAdapter } from "@/lib/storage/privateStorage";
import { resolveTenantContextForRequest } from "@/lib/serverTenantContext";
import { requireTenantVendorPermission } from "@/lib/serverVendorAccess";

const DOCUMENT_BUCKET = "Vendor-Documents";

function adminClient() {
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  if (!serviceRoleKey) throw new Error("Missing SUPABASE_SERVICE_ROLE_KEY.");
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, serviceRoleKey);
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const access = await requireTenantVendorPermission(request, "edit");
    if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });

    const { id: vendorId } = await params;
    const documentId = new URL(request.url).searchParams.get("document_id");
    if (!documentId) return NextResponse.json({ error: "Document id is required." }, { status: 400 });

    const supabase = adminClient();
    const tenant = await resolveTenantContextForRequest(supabase, request, access.user);
    if (!tenant) return NextResponse.json({ error: "Tenant context could not be verified." }, { status: 403 });

    const { data: document, error } = await supabase
      .from("vendor_documents")
      .select("id, organization_id, vendor_id, file_name, file_url")
      .eq("id", documentId)
      .eq("vendor_id", vendorId)
      .eq("organization_id", tenant.organizationId)
      .maybeSingle();
    if (error) throw error;
    if (!document) return NextResponse.json({ error: "Document was not found." }, { status: 404 });

    const oldPath = String(document.file_url || "").trim();
    const expectedPrefix = `${tenant.organizationId}/vendors/${vendorId}/`;
    if (!oldPath.startsWith(expectedPrefix)) {
      return NextResponse.json({ error: "Legacy or cross-organization vendor document references require a reviewed migration." }, { status: 409 });
    }

    const { error: clearError } = await supabase
      .from("vendor_documents")
      .update({ file_url: null, remarks: "Private storage object removed by an authorized organization user." })
      .eq("id", documentId)
      .eq("vendor_id", vendorId)
      .eq("organization_id", tenant.organizationId);
    if (clearError) throw clearError;

    try {
      await createPrivateStorageAdapter(supabase).delete({ bucket: DOCUMENT_BUCKET, key: oldPath });
    } catch (storageError) {
      await supabase.from("vendor_documents").update({ file_url: oldPath, remarks: null }).eq("id", documentId).eq("vendor_id", vendorId).eq("organization_id", tenant.organizationId);
      throw storageError;
    }

    try {
      await recordAuditEvent(supabase, access.user, {
        organizationId: tenant.organizationId,
        moduleCode: "vendors",
        entityType: "vendor_document",
        recordId: documentId,
        recordNumber: document.file_name || documentId,
        action: "update",
        actionCategory: "delete",
        activityLabel: "Removed Vendor Document",
        description: `Removed private storage object for vendor document ${document.file_name || documentId}.`,
        workflowStage: "Document Change",
        oldValues: { file_url: oldPath },
        newValues: { file_url: null },
      }, request);
    } catch (auditError) {
      console.error("[Master Audit] Vendor document removal audit failed", auditError);
    }

    return NextResponse.json({ success: true, document_id: documentId });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || "Failed to remove vendor document." }, { status: 500 });
  }
}
