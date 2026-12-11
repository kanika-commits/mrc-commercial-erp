import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requireAnyPermission, requirePermission } from "@/lib/serverPermissions";
import { recordAuditEvent } from "@/lib/auditEvent";
import {
  isInOrganizationScope,
  loadOrganizationScopeForUser,
} from "@/lib/serverOrganizationScope";
import { syncPilotWorkOrderToDrive } from "@/lib/workOrderPilotDriveSync.server";
import {
  removeWorkOrderStorageObjects,
  uploadPendingWorkOrderDocument,
  WORK_ORDER_DOCUMENT_BUCKET,
} from "@/lib/workOrderDocumentLifecycle.server";
import { resolveTenantContextForRequest } from "@/lib/serverTenantContext";

const MODULE_CODE = "work_orders";
const ALLOWED_STATUSES = new Set([
  "yet_to_start",
  "active",
  "completed",
  "suspended",
  "terminated",
]);

function sameTextValue(current: any, next: any) {
  return String(current ?? "").trim() === String(next ?? "").trim();
}

function sameNumberValue(current: any, next: any) {
  const currentNumber = Number(current ?? 0);
  const nextNumber = Number(next ?? 0);
  return Number.isFinite(currentNumber) && Number.isFinite(nextNumber)
    ? currentNumber === nextNumber
    : sameTextValue(current, next);
}

function adminClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

  if (!serviceRoleKey) {
    throw new Error("Missing SUPABASE_SERVICE_ROLE_KEY.");
  }

  return createClient(supabaseUrl, serviceRoleKey);
}

async function loadActorAssignments(admin: ReturnType<typeof adminClient>, userId: string) {
  const { data, error } = await admin
    .from("user_access_assignments")
    .select("company_id, site_id")
    .eq("user_id", userId);

  if (error) throw error;

  return {
    companyIds: Array.from(
      new Set((data || []).map((row) => row.company_id).filter(Boolean)),
    ) as string[],
    siteIds: Array.from(
      new Set((data || []).map((row) => row.site_id).filter(Boolean)),
    ) as string[],
  };
}

function isWorkOrderInActorScope(
  workOrder: any,
  organizationScope: string[] | null,
  assignments: { companyIds: string[]; siteIds: string[] },
) {
  if (!isInOrganizationScope(organizationScope, workOrder?.organization_id)) {
    return false;
  }

  if (assignments.siteIds.length > 0) {
    return assignments.siteIds.includes(workOrder.site_id);
  }

  if (assignments.companyIds.length > 0) {
    return assignments.companyIds.includes(workOrder.company_id);
  }

  return true;
}

function isGoogleDriveUrl(value: string | null | undefined) {
  const url = String(value || "").trim();
  return (
    url.startsWith("https://drive.google.com/") ||
    url.startsWith("https://docs.google.com/")
  );
}

function isPendingApproval(value: string | null | undefined) {
  const status = String(value || "").trim().toLowerCase();
  return !status || status === "pending" || status === "draft";
}

function isApprovedApproval(value: string | null | undefined) {
  return String(value || "").trim().toLowerCase() === "approved";
}

function readFormString(formData: FormData, key: string) {
  const value = formData.get(key);
  if (typeof value !== "string") return undefined;
  return value.trim();
}

function readJsonString(payload: any, key: string) {
  if (!Object.prototype.hasOwnProperty.call(payload, key)) return undefined;
  return String(payload[key] ?? "").trim();
}

function isMissingTextValue(value: unknown) {
  return String(value ?? "").trim() === "";
}

function isMissingNumericValue(value: unknown, allowZero = false) {
  if (value === null || value === undefined || value === "") return true;
  const numericValue = Number(value);
  if (!Number.isFinite(numericValue)) return false;
  return allowZero ? numericValue === 0 : false;
}

function normalizeStoragePath(document: any) {
  const explicitPath = String(document?.file_path || "").trim();
  if (explicitPath && !isGoogleDriveUrl(explicitPath)) {
    return explicitPath.replace(/^\/+/, "");
  }

  const raw = String(document?.file_url || "").trim();
  if (!raw || isGoogleDriveUrl(raw)) return "";
  if (!raw.startsWith("http")) return raw.replace(/^\/+/, "");

  const markers = [
    `/storage/v1/object/public/${WORK_ORDER_DOCUMENT_BUCKET}/`,
    `/storage/v1/object/sign/${WORK_ORDER_DOCUMENT_BUCKET}/`,
  ];

  for (const marker of markers) {
    const markerIndex = raw.indexOf(marker);
    if (markerIndex >= 0) {
      return decodeURIComponent(raw.slice(markerIndex + marker.length));
    }
  }

  return raw;
}

async function replacePendingWorkOrderPdf(
  admin: ReturnType<typeof adminClient>,
  workOrder: any,
  file: File,
  user: any
) {
  const { data: currentDocument, error: documentError } = await admin
    .from("work_order_documents")
    .select("id, file_name, file_url, file_path, uploaded_at")
    .eq("work_order_id", workOrder.id)
    .eq("organization_id", workOrder.organization_id)
    .order("uploaded_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (documentError) throw documentError;

  if (isGoogleDriveUrl(currentDocument?.file_url) || isGoogleDriveUrl(currentDocument?.file_path)) {
    throw new Error("A pending Work Order document cannot already be stored in Google Drive.");
  }

  const previousPath = currentDocument ? normalizeStoragePath(currentDocument) : "";
  const pendingDocument = await uploadPendingWorkOrderDocument(
    admin,
    workOrder.organization_id,
    workOrder.id,
    file,
  );

  const nextDocument = {
    organization_id: workOrder.organization_id,
    work_order_id: workOrder.id,
    file_name: pendingDocument.fileName,
    file_url: pendingDocument.filePath,
    file_path: pendingDocument.filePath,
    uploaded_at: new Date().toISOString(),
    drive_sync_key: "pending-work-order",
    drive_sync_status: "pending",
  };

  try {
    const result = currentDocument?.id
      ? await admin.from("work_order_documents").update(nextDocument).eq("id", currentDocument.id).eq("organization_id", workOrder.organization_id)
      : await admin.from("work_order_documents").insert(nextDocument);
    if (result.error) throw result.error;
  } catch (error: any) {
    await removeWorkOrderStorageObjects(admin, [pendingDocument.filePath]).catch(() => undefined);
    throw new Error(`Replacement PDF was stored but ERP file metadata could not be updated: ${error.message}`);
  }

  if (previousPath && previousPath !== pendingDocument.filePath) {
    await removeWorkOrderStorageObjects(admin, [previousPath]);
  }

  const replacementSnapshot = {
    action: "pending_pdf_replaced",
    previous_file: currentDocument || null,
    replacement_file: {
      file_name: nextDocument.file_name,
      file_url: nextDocument.file_url,
      file_path: nextDocument.file_path,
      uploaded_at: nextDocument.uploaded_at,
    },
  };

  try {
    await recordAuditEvent(admin, user, {
      organizationId: workOrder.organization_id,
      companyId: workOrder.company_id,
      siteId: workOrder.site_id,
      moduleCode: MODULE_CODE,
      entityType: "work_order",
      recordId: workOrder.id,
      recordNumber: workOrder.wo_number,
      action: "upload",
      actionCategory: "document",
      activityLabel: "Replaced Work Order PDF",
      description: "Pending Work Order original PDF replaced in Supabase Storage before approval.",
      workflowStage: "Before Approval",
      oldValues: { previous_file: currentDocument || null },
      newValues: replacementSnapshot.replacement_file,
      deleteSnapshot: {
        documentType: "Work Order PDF Replacement",
        documentId: workOrder.id,
        documentNumber: workOrder.wo_number,
        deletionReason: "Pending Work Order original PDF replaced before approval.",
        recordSnapshot: replacementSnapshot,
      },
    });
  } catch (auditError) {
    console.error("[Commercial Audit] Work Order PDF replacement audit failed", auditError);
  }
}

async function loadScopedWorkOrder(
  admin: ReturnType<typeof adminClient>,
  userId: string,
  workOrderId: string,
  request?: Request,
  user?: any,
) {
  const { data: workOrder, error } = await admin
    .from("work_orders")
    .select("id, organization_id, company_id, site_id, wo_number, status, approval_status")
    .eq("id", workOrderId)
    .maybeSingle();

  if (error) throw error;

  if (!workOrder) {
    return { error: "Work Order was not found.", status: 404 } as const;
  }

  if (request) {
    const tenant = await resolveTenantContextForRequest(admin, request, user || ({ id: userId } as any));
    if (!tenant || tenant.organizationId !== workOrder.organization_id) {
      return { error: "You do not have access to this Work Order.", status: 403 } as const;
    }
  }

  const [organizationScope, assignments] = await Promise.all([
    loadOrganizationScopeForUser(admin, userId),
    loadActorAssignments(admin, userId),
  ]);

  if (!isWorkOrderInActorScope(workOrder, organizationScope, assignments)) {
    return { error: "You do not have access to this Work Order.", status: 403 } as const;
  }

  return { workOrder } as const;
}

async function loadOptionalWorkOrderRows(
  admin: ReturnType<typeof adminClient>,
  table: string,
  workOrderId: string,
) {
  const { data, error } = await admin.from(table).select("*").eq("work_order_id", workOrderId);
  if (error && ["42P01", "42703", "PGRST204", "PGRST205"].includes(error.code)) return [];
  if (error) throw error;
  return data || [];
}

async function rejectPendingWorkOrder(
  admin: ReturnType<typeof adminClient>,
  workOrder: any,
  actor: any,
  request: Request,
) {
  const [documents, driveFolders, fileRows] = await Promise.all([
    loadOptionalWorkOrderRows(admin, "work_order_documents", workOrder.id),
    loadOptionalWorkOrderRows(admin, "work_order_drive_folders", workOrder.id),
    loadOptionalWorkOrderRows(admin, "work_order_files", workOrder.id),
  ]);

  const driveDocuments = documents.filter((document: any) => isGoogleDriveUrl(document.file_url) || isGoogleDriveUrl(document.file_path));
  if (driveFolders.length || fileRows.length || driveDocuments.length) {
    return {
      blocked: true as const,
      reason: driveFolders.length || driveDocuments.length
        ? "Pending Work Order has Drive references or folder metadata; external Drive cleanup must be reviewed before rejection."
        : "Pending Work Order has legacy file records; their retention and cleanup contract must be reviewed before rejection.",
    };
  }

  const storagePaths = documents
    .filter((document: any) => !isGoogleDriveUrl(document.file_url) && !isGoogleDriveUrl(document.file_path))
    .map((document: any) => normalizeStoragePath(document))
    .filter(Boolean);

  try {
    await recordAuditEvent(admin, actor, {
      organizationId: workOrder.organization_id,
      companyId: workOrder.company_id,
      siteId: workOrder.site_id,
      moduleCode: MODULE_CODE,
      entityType: "work_order",
      recordId: workOrder.id,
      recordNumber: workOrder.wo_number,
      action: "reject",
      actionCategory: "workflow",
      activityLabel: "Rejected and Deleted Work Order",
      description: "Pending Work Order rejected and hard-deleted from the approval workflow.",
      workflowStage: "Before Approval",
      oldValues: workOrder,
      deleteSnapshot: {
        documentType: "Rejected Work Order",
        documentId: workOrder.id,
        documentNumber: workOrder.wo_number,
        deletionReason: "Pending Work Order rejected and hard-deleted.",
        recordSnapshot: workOrder,
        relatedSnapshot: { work_order_documents: documents },
        fileSnapshot: { bucket: WORK_ORDER_DOCUMENT_BUCKET, paths: storagePaths },
      },
    }, request);
  } catch (auditError) {
    console.error("[Commercial Audit] Rejected Work Order audit failed", auditError);
  }

  const { data: deleted, error: deleteError } = await admin.rpc("delete_work_order_atomic", {
    p_work_order_id: workOrder.id,
  });
  if (deleteError) throw deleteError;

  await removeWorkOrderStorageObjects(admin, storagePaths);
  return { blocked: false as const, deleted: true, snapshot: deleted || workOrder };
}

async function requireEditPermission(request: Request) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  const token = request.headers.get("authorization")?.replace("Bearer ", "");

  if (!token) {
    return { error: "Missing auth token.", status: 401 } as const;
  }

  const authClient = createClient(supabaseUrl, anonKey);
  const admin = createClient(supabaseUrl, serviceRoleKey);

  const {
    data: { user },
    error: userError,
  } = await authClient.auth.getUser(token);

  if (userError) throw userError;

  if (!user) {
    return { error: "User not found.", status: 401 } as const;
  }

  const { data: userRoles, error: userRolesError } = await admin
    .from("user_roles")
    .select("role_id")
    .eq("user_id", user.id);

  if (userRolesError) throw userRolesError;

  const roleIds = (userRoles || []).map((row) => row.role_id).filter(Boolean);

  const { data: userPermissions, error: userPermissionError } = await admin
    .from("user_permissions")
    .select("module_code, action_code, allowed")
    .eq("user_id", user.id);

  if (userPermissionError) throw userPermissionError;

  let roleCodes: string[] = [];
  let rolePermissions: any[] = [];

  if (roleIds.length > 0) {
    const [{ data: roles, error: rolesError }, { data: permissions, error: permissionsError }] =
      await Promise.all([
        admin.from("roles").select("role_code").in("id", roleIds),
        admin
          .from("role_permissions")
          .select("module_code, action_code, allowed")
          .in("role_id", roleIds),
      ]);

    if (rolesError) throw rolesError;
    if (permissionsError) throw permissionsError;

    roleCodes = (roles || []).map((role) => role.role_code).filter(Boolean);
    rolePermissions = permissions || [];
  }

  if (roleCodes.includes("platform_owner")) {
    return { user } as const;
  }

  const allowed = [...rolePermissions, ...(userPermissions || [])].some(
    (permission) =>
      permission.allowed === true &&
      ((permission.module_code === "*" && permission.action_code === "*") ||
        (permission.module_code === MODULE_CODE && permission.action_code === "edit"))
  );

  if (!allowed) {
    return {
      error: "You do not have permission to edit Work Orders.",
      status: 403,
    } as const;
  }

  return { user } as const;
}

async function requirePlatformOwner(request: Request) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
  const token = request.headers.get("authorization")?.replace("Bearer ", "");

  if (!token) {
    return { error: "Missing auth token.", status: 401 } as const;
  }

  const authClient = createClient(supabaseUrl, anonKey);
  const {
    data: { user },
    error: userError,
  } = await authClient.auth.getUser(token);

  if (userError) throw userError;

  if (!user) {
    return { error: "User not found.", status: 401 } as const;
  }

  const admin = adminClient();
  const [
    { data: userRoles, error: userRolesError },
    { data: userPermissions, error: userPermissionsError },
  ] = await Promise.all([
    admin.from("user_roles").select("role_id").eq("user_id", user.id),
    admin
      .from("user_permissions")
      .select("module_code, action_code, allowed")
      .eq("user_id", user.id),
  ]);

  if (userRolesError) throw userRolesError;
  if (userPermissionsError) throw userPermissionsError;

  const roleIds = (userRoles || []).map((row) => row.role_id).filter(Boolean);
  let roleCodes: string[] = [];
  let rolePermissions: any[] = [];

  if (roleIds.length > 0) {
    const [
      { data: roles, error: rolesError },
      { data: permissions, error: permissionsError },
    ] = await Promise.all([
      admin.from("roles").select("role_code").in("id", roleIds),
      admin
        .from("role_permissions")
        .select("module_code, action_code, allowed")
        .in("role_id", roleIds),
    ]);

    if (rolesError) throw rolesError;
    if (permissionsError) throw permissionsError;
    roleCodes = (roles || []).map((role) => role.role_code).filter(Boolean);
    rolePermissions = permissions || [];
  }

  const hasWildcard = [...rolePermissions, ...(userPermissions || [])].some(
    (permission) =>
      permission.allowed === true &&
      permission.module_code === "*" &&
      permission.action_code === "*"
  );

  if (!roleCodes.includes("platform_owner") && !hasWildcard) {
    return {
      error: "Only Platform Owner can undo Work Order suspension.",
      status: 403,
    } as const;
  }

  return { user } as const;
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const contentType = request.headers.get("content-type") || "";
    let payload: any = {};
    let formData: FormData | null = null;

    if (contentType.includes("multipart/form-data")) {
      formData = await request.formData();
      payload = Object.fromEntries(formData.entries());
    } else {
      payload = await request.json().catch(() => ({}));
    }

    const action = String(payload.action || "").trim().toLowerCase();

    if (["sync_drive", "sync_to_drive", "resync_drive"].includes(action)) {
      const admin = adminClient();
      const permission = await requirePermission(request, MODULE_CODE, "edit");

      if ("response" in permission) {
        return permission.response;
      }

      const scopedWorkOrder = await loadScopedWorkOrder(admin, permission.user.id, id, request, permission.user);

      if ("error" in scopedWorkOrder) {
        return NextResponse.json({ error: scopedWorkOrder.error }, { status: scopedWorkOrder.status });
      }

      if (!isApprovedApproval(scopedWorkOrder.workOrder.approval_status)) {
        return NextResponse.json(
          { error: "Drive sync is available only for an approved Work Order." },
          { status: 409 },
        );
      }

      const driveSync = await syncPilotWorkOrderToDrive(
        admin,
        id,
        scopedWorkOrder.workOrder.organization_id,
      );

      return NextResponse.json({ work_order_id: id, drive_sync: driveSync });
    }

    if (action === "delete") {
      const permission = await requirePermission(request, "work_orders", "delete");
      if ("response" in permission) return permission.response;
      const admin = adminClient();
      const scopedWorkOrder = await loadScopedWorkOrder(admin, permission.user.id, id, request);
      if ("error" in scopedWorkOrder) {
        return NextResponse.json({ error: scopedWorkOrder.error }, { status: scopedWorkOrder.status });
      }
      const { error } = await admin
        .from("work_orders")
        .update({ status: "deleted" })
        .eq("id", id)
        .eq("organization_id", scopedWorkOrder.workOrder.organization_id);
      if (error) throw error;
      return NextResponse.json({ work_order_id: id, deleted: true });
    }

    if (action === "send_back") {
      const permission = await requirePermission(request, "wo_approval", "approve");
      if ("response" in permission) return permission.response;
      const comment = String(payload.comment || payload.reason || "").trim();
      if (!comment) {
        return NextResponse.json({ error: "A send-back comment is required." }, { status: 400 });
      }
      const admin = adminClient();
      const scopedWorkOrder = await loadScopedWorkOrder(admin, permission.user.id, id, request);
      if ("error" in scopedWorkOrder) {
        return NextResponse.json({ error: scopedWorkOrder.error }, { status: scopedWorkOrder.status });
      }
      const approvalStatus = String(scopedWorkOrder.workOrder.approval_status || "").trim().toLowerCase();
      if (approvalStatus === "draft" || approvalStatus !== "pending") {
        return NextResponse.json({ error: "Only submitted pending Work Orders can be sent back." }, { status: 409 });
      }
      const { error: sendBackError } = await admin
        .from("work_orders")
        .update({ approval_status: "sent_back" })
        .eq("id", id)
        .eq("organization_id", scopedWorkOrder.workOrder.organization_id)
        .eq("approval_status", "pending");
      if (sendBackError) throw sendBackError;
      try {
        await recordAuditEvent(admin, permission.user, {
          organizationId: scopedWorkOrder.workOrder.organization_id,
          companyId: scopedWorkOrder.workOrder.company_id,
          siteId: scopedWorkOrder.workOrder.site_id,
          moduleCode: MODULE_CODE,
          entityType: "work_order",
          recordId: scopedWorkOrder.workOrder.id,
          recordNumber: scopedWorkOrder.workOrder.wo_number,
          // Production's audit constraint permits reject/update; retain the
          // Send Back semantics in the label and description.
          action: "reject",
          actionCategory: "workflow",
          activityLabel: "Sent Back Work Order",
          description: comment,
          workflowStage: "Before Approval",
          reason: comment,
          oldValues: { status: scopedWorkOrder.workOrder.status, approval_status: scopedWorkOrder.workOrder.approval_status },
          newValues: { status: scopedWorkOrder.workOrder.status, approval_status: scopedWorkOrder.workOrder.approval_status, send_back_comment: comment },
        }, request);
      } catch (auditError) {
        console.error("[Commercial Audit] Work Order send-back audit failed", auditError);
        return NextResponse.json({ error: "Could not save the send-back comment." }, { status: 500 });
      }
      return NextResponse.json({ work_order_id: id, sent_back: true, comment });
    }

    if (["undo_suspension", "undo_suspend", "reactivate", "reactivated"].includes(action)) {
      const platformOwner = await requirePlatformOwner(request);

      if ("error" in platformOwner) {
        return NextResponse.json(
          { error: platformOwner.error },
          { status: platformOwner.status },
        );
      }

      const reason = String(payload.reactivation_reason || payload.reason || "").trim();

      if (reason.length < 10) {
        return NextResponse.json(
          { error: "Reason must be at least 10 characters." },
          { status: 400 },
        );
      }

      const admin = adminClient();
      const { data: workOrder, error: workOrderError } = await admin
        .from("work_orders")
        .select(
          "id, organization_id, wo_number, status, approval_status, approved_at"
        )
        .eq("id", id)
        .maybeSingle();

      if (workOrderError) throw workOrderError;

      if (!workOrder) {
        return NextResponse.json(
          { error: "Work Order was not found." },
          { status: 404 },
        );
      }

      const currentStatus = String(workOrder.status || "").trim().toLowerCase();
      const currentApprovalStatus = String(workOrder.approval_status || "")
        .trim()
        .toLowerCase();

      if (
        !["suspended", "cancelled"].includes(currentStatus) &&
        !["suspended", "cancelled", "rejected"].includes(currentApprovalStatus)
      ) {
        return NextResponse.json(
          { error: "Only suspended Work Orders can have suspension undone." },
          { status: 400 },
        );
      }

      const { data: suspensionAudit, error: suspensionAuditError } = await admin
        .from("deleted_records_audit")
        .select("record_snapshot")
        .eq("module_code", MODULE_CODE)
        .eq("document_id", id)
        .eq("document_type", "Work Order Suspension")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (suspensionAuditError) throw suspensionAuditError;

      const previousApprovalStatus = String(
        suspensionAudit?.record_snapshot?.previous_approval_status || ""
      )
        .trim()
        .toLowerCase();
      const restoredApprovalStatus =
        previousApprovalStatus === "approved"
          ? "approved"
          : previousApprovalStatus === "pending"
            ? "pending"
            : workOrder.approved_at
              ? "approved"
              : "pending";

      const { error: updateError } = await admin
        .from("work_orders")
        .update({
          status: "active",
          approval_status: restoredApprovalStatus,
        })
        .eq("id", id)
        .eq("organization_id", workOrder.organization_id);

      if (updateError) throw updateError;

      const undoSnapshot = {
        action: "suspension_undone",
        suspended_status: workOrder.status,
        suspended_approval_status: workOrder.approval_status,
        restored_status: "active",
        restored_approval_status: restoredApprovalStatus,
        undone_at: new Date().toISOString(),
        reason,
      };

      try {
        await recordAuditEvent(admin, platformOwner.user, {
          organizationId: workOrder.organization_id,
          moduleCode: MODULE_CODE,
          entityType: "work_order",
          recordId: workOrder.id,
          recordNumber: workOrder.wo_number,
          action: "resume",
          actionCategory: "workflow",
          activityLabel: "Resumed Work Order",
          description: `Resumed Work Order ${workOrder.wo_number}.`,
          workflowStage: "Resumed",
          reason,
          oldValues: {
            status: workOrder.status,
            approval_status: workOrder.approval_status,
          },
          newValues: {
            status: "active",
            approval_status: restoredApprovalStatus,
          },
          deleteSnapshot: {
            documentType: "Work Order Suspension Undo",
            documentId: workOrder.id,
            documentNumber: workOrder.wo_number,
            deletionReason: reason,
            recordSnapshot: undoSnapshot,
          },
        }, request);
      } catch (auditError) {
        console.error("[Commercial Audit] Work Order resume audit failed", auditError);
      }

      return NextResponse.json({
        work_order_id: id,
        suspension_undone: true,
        status: "active",
        approval_status: restoredApprovalStatus,
      });
    }

    if (["update_details", "update", "save_corrections"].includes(action)) {
      const admin = adminClient();
      const { data: workOrder, error: workOrderError } = await admin
        .from("work_orders")
        .select(
          "id, organization_id, company_id, site_id, wo_number, wo_type, description, wo_date, wo_value, gst_percent, status, approval_status, approved_at"
        )
        .eq("id", id)
        .maybeSingle();

      if (workOrderError) throw workOrderError;

      if (!workOrder) {
        return NextResponse.json(
          { error: "Work Order was not found." },
          { status: 404 },
        );
      }

      const approvalStatus = String(workOrder.approval_status || "")
        .trim()
        .toLowerCase();
      const lifecycleStatus = String(workOrder.status || "").trim().toLowerCase();
      const pending = isPendingApproval(approvalStatus);
      const approved = isApprovedApproval(approvalStatus);

      if (lifecycleStatus === "suspended" || ["suspended", "rejected"].includes(approvalStatus)) {
        return NextResponse.json(
          { error: "Suspended Work Orders are read-only. Undo suspension before editing." },
          { status: 409 },
        );
      }

      const sentBack = approvalStatus === "sent_back";
      if (!pending && !approved && !sentBack) {
        return NextResponse.json(
          { error: "This Work Order cannot be edited in its current approval state." },
          { status: 409 },
        );
      }

      const permission = sentBack
        ? await requirePermission(request, MODULE_CODE, "edit")
        : pending
        ? await requireAnyPermission(request, [
            { moduleCode: "wo_approval", actionCode: "edit" },
            { moduleCode: "wo_approval", actionCode: "upload" },
          ])
        : await requirePermission(request, MODULE_CODE, "edit");

      if ("response" in permission) {
        return permission.response;
      }

      const scopedWorkOrder = await loadScopedWorkOrder(admin, permission.user.id, id, request, permission.user);

      if ("error" in scopedWorkOrder) {
        return NextResponse.json(
          { error: scopedWorkOrder.error },
          { status: scopedWorkOrder.status },
        );
      }

      const updatePayload: Record<string, any> = {};
      const textValue = (key: string) =>
        formData ? readFormString(formData, key) : readJsonString(payload, key);
      const neverEditableFields = ["wo_number", "approval_status"];
      for (const forbiddenField of neverEditableFields) {
        if (textValue(forbiddenField) !== undefined) {
          return NextResponse.json(
            { error: "Work Order number and approval status cannot be edited here." },
            { status: 403 },
          );
        }
      }

      const allowedTextFields = pending || sentBack
        ? ["description", "wo_type", "wo_date", "wo_value", "gst_percent"]
        : ["description", "wo_type", "status", "wo_date", "wo_value", "gst_percent"];

      for (const field of allowedTextFields) {
        const value = textValue(field);
        if (value === undefined) continue;

        if (field === "wo_value" || field === "gst_percent") {
          const numericValue = Number(value);
          if (!Number.isFinite(numericValue) || numericValue < 0) {
            return NextResponse.json(
              { error: `${field === "wo_value" ? "Work Order value" : "GST percent"} must be a valid number.` },
              { status: 400 },
            );
          }
          if (pending && sameNumberValue(workOrder[field], numericValue)) {
            continue;
          }
          updatePayload[field] = numericValue;
        } else if (field === "status") {
          const statusValue = value.toLowerCase();
          if (!ALLOWED_STATUSES.has(statusValue)) {
            return NextResponse.json(
              { error: "Invalid Work Order status." },
              { status: 400 },
            );
          }
          if (pending && sameTextValue(workOrder.status, statusValue)) {
            continue;
          }
          updatePayload.status = statusValue;
        } else if (field === "wo_date") {
          const nextDate = value || null;
          if (pending && sameTextValue(workOrder.wo_date, nextDate)) {
            continue;
          }
          updatePayload.wo_date = nextDate;
        } else {
          const nextValue = value || null;
          const currentValue = workOrder[field as keyof typeof workOrder];
          if (pending && sameTextValue(currentValue, nextValue)) {
            continue;
          }
          updatePayload[field] = nextValue;
        }
      }

      if (!pending) {
        for (const forbiddenField of [
          "company_id",
          "site_id",
          "vendor_id",
          "primary_vendor_id",
          "retention",
          "retention_percent",
          "security_deposit",
          "security_amount",
        ]) {
          if (textValue(forbiddenField) !== undefined) {
            return NextResponse.json(
              { error: "Approved Work Orders cannot change company, site, vendor or locked commercial fields." },
              { status: 403 },
            );
          }
        }

        if (
          textValue("wo_date") !== undefined &&
          !isMissingTextValue(workOrder.wo_date)
        ) {
          return NextResponse.json(
            { error: "Approved Work Order date is already set and cannot be changed here." },
            { status: 403 },
          );
        }

        if (
          textValue("wo_value") !== undefined &&
          !isMissingNumericValue(workOrder.wo_value, true)
        ) {
          return NextResponse.json(
            { error: "Approved Work Order value is already set and cannot be changed here." },
            { status: 403 },
          );
        }

        if (
          textValue("gst_percent") !== undefined &&
          !isMissingNumericValue(workOrder.gst_percent, false)
        ) {
          return NextResponse.json(
            { error: "Approved Work Order GST percent is already set and cannot be changed here." },
            { status: 403 },
          );
        }
      }

      const replacementFile =
        formData?.get("work_order_file") instanceof File
          ? (formData.get("work_order_file") as File)
          : null;

      let actionUser = permission.user;

      if ((pending || sentBack) && Object.keys(updatePayload).length > 0) {
        const editPermission = await requirePermission(request, "wo_approval", "edit");

        if ("response" in editPermission) {
          return editPermission.response;
        }

        actionUser = editPermission.user;
      }

      if (replacementFile && replacementFile.size > 0) {
        if (!pending) {
          return NextResponse.json(
            { error: "Original Work Order PDF cannot be replaced after approval." },
            { status: 403 },
          );
        }

        const uploadPermission = await requirePermission(request, "wo_approval", "upload");

        if ("response" in uploadPermission) {
          return uploadPermission.response;
        }

        actionUser = uploadPermission.user;

        await replacePendingWorkOrderPdf(admin, workOrder, replacementFile, uploadPermission.user);
      }

      if (Object.keys(updatePayload).length > 0) {
        const { error: updateError } = await admin
          .from("work_orders")
          .update(updatePayload)
          .eq("id", id)
          .eq("organization_id", scopedWorkOrder.workOrder.organization_id);

        if (updateError) throw updateError;

        const correctionReason = pending
          ? "Pending Work Order details corrected before approval."
          : "Approved Work Order allowed fields updated.";
        const previousValues = {
          description: workOrder.description,
          wo_type: workOrder.wo_type,
          wo_date: workOrder.wo_date,
          wo_value: workOrder.wo_value,
          gst_percent: workOrder.gst_percent,
          status: workOrder.status,
          approval_status: workOrder.approval_status,
        };
        const correctionSnapshot = {
          action: pending ? "pending_correction" : "approved_allowed_edit",
          previous: previousValues,
          updated: updatePayload,
        };

        try {
          await recordAuditEvent(admin, actionUser, {
            organizationId: workOrder.organization_id,
            companyId: workOrder.company_id,
            siteId: workOrder.site_id,
            moduleCode: MODULE_CODE,
            entityType: "work_order",
            recordId: workOrder.id,
            recordNumber: workOrder.wo_number,
            action: "update",
            actionCategory: "update",
            activityLabel: pending ? "Corrected Work Order" : "Updated Work Order",
            description: correctionReason,
            workflowStage: pending ? "Before Approval" : "After Approval",
            reason: correctionReason,
            oldValues: previousValues,
            newValues: updatePayload,
            deleteSnapshot: {
              documentType: "Work Order Correction",
              documentId: workOrder.id,
              documentNumber: workOrder.wo_number,
              deletionReason: correctionReason,
              recordSnapshot: correctionSnapshot,
            },
          }, request);
        } catch (auditError) {
          console.error("[Commercial Audit] Work Order correction audit failed", auditError);
        }
      }

      return NextResponse.json({
        work_order_id: id,
        updated: true,
        pdf_replaced: Boolean(replacementFile && replacementFile.size > 0),
      });
    }

    if (["approved", "approve"].includes(action)) {
      const permission = await requirePermission(request, "wo_approval", "approve");

      if ("response" in permission) {
        return permission.response;
      }

      const admin = adminClient();
      const scopedWorkOrder = await loadScopedWorkOrder(admin, permission.user.id, id, request, permission.user);

      if ("error" in scopedWorkOrder) {
        return NextResponse.json(
          { error: scopedWorkOrder.error },
          { status: scopedWorkOrder.status },
        );
      }

      if (String(scopedWorkOrder.workOrder.approval_status || "").trim().toLowerCase() !== "pending") {
        return NextResponse.json(
          { error: "Only submitted pending Work Orders can be approved." },
          { status: 409 },
        );
      }

      const userEmail = permission.user.email || "";
      const userName =
        permission.user.user_metadata?.full_name ||
        permission.user.user_metadata?.name ||
        userEmail;

      const { data: updatedApproval, error: updateError } = await admin
        .from("work_orders")
        .update({
          approval_status: "approved",
          status: "active",
          approved_by_name: userName,
          approved_by_email: userEmail,
          approved_at: new Date().toISOString(),
        })
        .eq("id", id)
        .eq("organization_id", scopedWorkOrder.workOrder.organization_id)
        .eq("approval_status", "pending")
        .select("id")
        .maybeSingle();

      if (updateError) throw updateError;
      if (!updatedApproval) {
        return NextResponse.json({ error: "The Work Order approval state changed; reload and try again." }, { status: 409 });
      }

      try {
        await recordAuditEvent(admin, permission.user, {
          organizationId: scopedWorkOrder.workOrder.organization_id,
          companyId: scopedWorkOrder.workOrder.company_id,
          siteId: scopedWorkOrder.workOrder.site_id,
          moduleCode: MODULE_CODE,
          entityType: "work_order",
          recordId: scopedWorkOrder.workOrder.id,
          recordNumber: scopedWorkOrder.workOrder.wo_number,
          action: "approve",
          actionCategory: "workflow",
          activityLabel: "Approved Work Order",
          description: `Approved Work Order ${scopedWorkOrder.workOrder.wo_number}.`,
          workflowStage: "Approved",
          oldValues: {
            status: scopedWorkOrder.workOrder.status,
            approval_status: scopedWorkOrder.workOrder.approval_status,
          },
          newValues: {
            status: "active",
            approval_status: "approved",
            approved_by_name: userName,
            approved_by_email: userEmail,
          },
        }, request);
      } catch (auditError) {
        console.error("[Commercial Audit] Work Order approval audit failed", auditError);
      }

      const driveSync = await syncPilotWorkOrderToDrive(admin, id, scopedWorkOrder.workOrder.organization_id);
      return NextResponse.json({ work_order_id: id, approved: true, drive_sync: driveSync });
    }

    if (["suspended", "suspend", "cancelled", "cancel", "rejected", "reject"].includes(action)) {
      const permission = await requirePermission(request, "wo_approval", "reject");

      if ("response" in permission) {
        return permission.response;
      }

      const admin = adminClient();
      const scopedWorkOrder = await loadScopedWorkOrder(admin, permission.user.id, id, request, permission.user);

      if ("error" in scopedWorkOrder) {
        return NextResponse.json(
          { error: scopedWorkOrder.error },
          { status: scopedWorkOrder.status },
        );
      }

      if (["rejected", "reject"].includes(action)
        && String(scopedWorkOrder.workOrder.approval_status || "").trim().toLowerCase() === "pending") {
        const result = await rejectPendingWorkOrder(admin, scopedWorkOrder.workOrder, permission.user, request);
        if (result.blocked) return NextResponse.json({ error: result.reason }, { status: 409 });
        return NextResponse.json({ work_order_id: id, rejected: true, deleted: true, audit_logged: true });
      }

      const { error: updateError } = await admin
        .from("work_orders")
        .update({
          approval_status: "suspended",
          status: "suspended",
        })
        .eq("id", id)
        .eq("organization_id", scopedWorkOrder.workOrder.organization_id);

      if (updateError) throw updateError;

      const suspensionSnapshot = {
        action: "suspended",
        previous_status: scopedWorkOrder.workOrder.status,
        previous_approval_status: scopedWorkOrder.workOrder.approval_status,
        suspended_status: "suspended",
        suspended_approval_status: "suspended",
        suspended_at: new Date().toISOString(),
      };

      try {
        await recordAuditEvent(admin, permission.user, {
          organizationId: scopedWorkOrder.workOrder.organization_id,
          companyId: scopedWorkOrder.workOrder.company_id,
          siteId: scopedWorkOrder.workOrder.site_id,
          moduleCode: MODULE_CODE,
          entityType: "work_order",
          recordId: scopedWorkOrder.workOrder.id,
          recordNumber: scopedWorkOrder.workOrder.wo_number,
          action: "suspend",
          actionCategory: "workflow",
          activityLabel: "Suspended Work Order",
          description: "Work Order suspended from approval workflow.",
          workflowStage: "Suspended",
          reason: "Work Order suspended from approval workflow.",
          oldValues: {
            status: scopedWorkOrder.workOrder.status,
            approval_status: scopedWorkOrder.workOrder.approval_status,
          },
          newValues: {
            status: "suspended",
            approval_status: "suspended",
          },
          deleteSnapshot: {
            documentType: "Work Order Suspension",
            documentId: scopedWorkOrder.workOrder.id,
            documentNumber: scopedWorkOrder.workOrder.wo_number,
            deletionReason: "Work Order suspended from approval workflow.",
            recordSnapshot: suspensionSnapshot,
          },
        }, request);
      } catch (auditError) {
        console.error("[Commercial Audit] Work Order suspension audit failed", auditError);
      }

      return NextResponse.json({ work_order_id: id, suspended: true });
    }

    const status = String(payload.status || "").trim().toLowerCase();

    const access = await requireEditPermission(request);

    if ("error" in access) {
      return NextResponse.json({ error: access.error }, { status: access.status });
    }

    if (!ALLOWED_STATUSES.has(status)) {
      return NextResponse.json(
        { error: "Invalid Work Order status." },
        { status: 400 }
      );
    }

    const admin = adminClient();
    const scopedWorkOrder = await loadScopedWorkOrder(admin, access.user.id, id);

    if ("error" in scopedWorkOrder) {
      return NextResponse.json(
        { error: scopedWorkOrder.error },
        { status: scopedWorkOrder.status },
      );
    }

    const { error: updateError } = await admin
      .from("work_orders")
      .update({ status })
      .eq("id", id)
      .eq("organization_id", scopedWorkOrder.workOrder.organization_id);

    if (updateError) throw updateError;

    try {
      await recordAuditEvent(admin, access.user, {
        organizationId: scopedWorkOrder.workOrder.organization_id,
        companyId: scopedWorkOrder.workOrder.company_id,
        siteId: scopedWorkOrder.workOrder.site_id,
        moduleCode: MODULE_CODE,
        entityType: "work_order",
        recordId: scopedWorkOrder.workOrder.id,
        recordNumber: scopedWorkOrder.workOrder.wo_number,
        action: "update",
        actionCategory: "update",
        activityLabel: "Updated Work Order Status",
        description: `Updated Work Order ${scopedWorkOrder.workOrder.wo_number} status to ${status}.`,
        workflowStage: "Status Change",
        oldValues: {
          status: scopedWorkOrder.workOrder.status,
        },
        newValues: { status },
      }, request);
    } catch (auditError) {
      console.error("[Commercial Audit] Work Order status audit failed", auditError);
    }

    return NextResponse.json({ work_order_id: id, status });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || "Failed to update Work Order status." },
      { status: 500 }
    );
  }
}
