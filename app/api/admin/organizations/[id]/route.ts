import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { recordAuditEvent } from "@/lib/auditEvent";
import { requirePermission } from "@/lib/serverPermissions";

const ACTIVE_MRC_ORGANIZATION_ID = "3b65abde-9f9f-4f1b-bd40-fa261a76920b";

function adminClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

  if (!serviceRoleKey) {
    throw new Error("Missing SUPABASE_SERVICE_ROLE_KEY.");
  }

  return createClient(supabaseUrl, serviceRoleKey);
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const permission = await requirePermission(request, "organizations", "edit");

    if ("response" in permission) {
      return permission.response;
    }

    const { id } = await params;
    const payload = await request.json().catch(() => ({}));
    const name = String(payload.name || "").trim();
    const code = String(payload.code || "").trim();
    const status = String(payload.status || "active").trim() || "active";

    if (!name) {
      return NextResponse.json(
        { error: "Organization name is required." },
        { status: 400 }
      );
    }

    if (!code) {
      return NextResponse.json(
        { error: "Organization code is required." },
        { status: 400 }
      );
    }

    const admin = adminClient();
    const { data: existingOrganization, error: existingError } = await admin
      .from("organizations")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    if (existingError) throw existingError;

    if (!existingOrganization) {
      return NextResponse.json(
        { error: "Organization was not found." },
        { status: 404 }
      );
    }

    const { error } = await admin
      .from("organizations")
      .update({ name, code, status })
      .eq("id", id);

    if (error) throw error;

    try {
      await recordAuditEvent(admin, permission.user, {
        organizationId: id,
        moduleCode: "organizations",
        entityType: "organization",
        recordId: id,
        recordNumber: code,
        action: status !== existingOrganization.status ? "update" : "update",
        actionCategory: "update",
        activityLabel: status !== existingOrganization.status ? "Updated Organization Status" : "Updated Organization",
        description: `Updated organization ${name}.`,
        workflowStage: status !== existingOrganization.status ? "Status Change" : null,
        oldValues: existingOrganization,
        newValues: { name, code, status },
      }, request);
    } catch (auditError) {
      console.error("[Admin Audit] Organization update audit failed", auditError);
    }

    return NextResponse.json({ organization_id: id });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || "Failed to update organization." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const permission = await requirePermission(request, "organizations", "delete");

    if ("response" in permission) {
      return permission.response;
    }

    const { id } = await params;
    const payload = await request.json().catch(() => ({}));
    const deletionReason = String(payload.deletion_reason || "").trim();
    const confirmationText = String(payload.confirmation_text || "").trim();

    if (id === ACTIVE_MRC_ORGANIZATION_ID) {
      return NextResponse.json(
        { error: "The active MRC organization cannot be deleted." },
        { status: 400 }
      );
    }

    if (confirmationText !== "DELETE" && deletionReason.length < 5) {
      return NextResponse.json(
        { error: "Enter a delete reason or type DELETE to confirm." },
        { status: 400 }
      );
    }

    const admin = adminClient();
    const { data: organization, error: organizationError } = await admin
      .from("organizations")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    if (organizationError) throw organizationError;

    if (!organization) {
      return NextResponse.json(
        { error: "Organization was not found." },
        { status: 404 }
      );
    }

    const { data: deletionResult, error: deletionRpcError } = await admin.rpc("delete_unused_organization", {
      p_organization_id: id,
    });
    if (deletionRpcError) throw deletionRpcError;

    if (!deletionResult?.deleted) {
      return NextResponse.json(
        {
          error: deletionResult?.error || "Organization cannot be deleted because it has linked records.",
          linked_counts: deletionResult?.linked_counts || {},
        },
        { status: 409 }
      );
    }

    try {
      await recordAuditEvent(admin, permission.user, {
        organizationId: organization.id,
        moduleCode: "organizations",
        entityType: "organization",
        recordId: organization.id,
        recordNumber: organization.code,
        action: "delete",
        actionCategory: "delete",
        activityLabel: "Deleted Organization",
        description: `Deleted organization ${organization.name || organization.code || organization.id}.`,
        reason: deletionReason || confirmationText,
        oldValues: organization,
        deleteSnapshot: {
          documentType: "Organization",
          documentId: organization.id,
          documentNumber: organization.code,
          deletionReason: deletionReason || confirmationText || "Organization deleted.",
          recordSnapshot: organization,
        },
      }, request);
    } catch (auditError) {
      console.error("[Admin Audit] Organization delete audit failed", auditError);
    }

    return NextResponse.json({ deleted: true, organization_id: id });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || "Failed to delete organization." },
      { status: 500 }
    );
  }
}
