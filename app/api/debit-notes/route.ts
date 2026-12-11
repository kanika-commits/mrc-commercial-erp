import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requireDeletePermission } from "@/lib/serverDeleteAudit";
import { recordAuditEvent } from "@/lib/auditEvent";
import { optimizeUploadFile } from "@/lib/fileOptimization";
import { uploadDriveFile } from "@/src/lib/googleDrive";
import { requirePermission } from "@/lib/serverPermissions";
import {
  isInOrganizationScope,
  loadActorOrganizationScope,
  loadOrganizationScopeForUser,
} from "@/lib/serverOrganizationScope";
import { resolveTenantContextForRequest } from "@/lib/serverTenantContext";
import { loadApprovalScope, loadAllowedWorkOrderIds, applyWorkOrderScope } from "@/app/api/approvals/_shared";
import { trackDisposableProcurementStorageObject } from "@/lib/disposableProcurementCleanup.server";

const DOCUMENT_BUCKET = "debit-note-documents";
const MODULE_CODE = "debit_notes";

function adminClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

  if (!serviceRoleKey) {
    throw new Error("Missing SUPABASE_SERVICE_ROLE_KEY.");
  }

  return createClient(supabaseUrl, serviceRoleKey);
}

async function requireUser(request: Request) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
  const token = request.headers.get("authorization")?.replace("Bearer ", "");

  if (!token) return { error: "Missing auth token.", status: 401 };

  const authClient = createClient(supabaseUrl, anonKey);
  const {
    data: { user },
    error,
  } = await authClient.auth.getUser(token);

  if (error) throw error;
  if (!user) return { error: "User not found.", status: 401 };

  return { user };
}

function safeFileName(name: string) {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_");
}

function normalized(value: string) {
  return value.trim().toLowerCase();
}

function duplicateErrorMessage(error: any) {
  const message = String(error?.message || "");
  const details = String(error?.details || "");
  const constraint = String(error?.constraint || "");
  const haystack = `${message} ${details} ${constraint}`.toLowerCase();

  if (
    error?.code === "23505" &&
    haystack.includes("debit_notes_unique_number_per_org")
  ) {
    return "Debit Note number already exists.";
  }

  return "";
}

function normalizeStoragePath(value: string | null) {
  const raw = String(value || "").trim();

  if (!raw) return "";
  if (!raw.startsWith("http")) return raw.replace(/^\/+/, "");

  const marker = `/storage/v1/object/public/${DOCUMENT_BUCKET}/`;
  const markerIndex = raw.indexOf(marker);

  if (markerIndex >= 0) {
    return decodeURIComponent(raw.slice(markerIndex + marker.length));
  }

  return raw;
}

function isGoogleDriveUrl(value: string | null | undefined) {
  const url = String(value || "").trim();
  return (
    url.startsWith("https://drive.google.com/") ||
    url.startsWith("https://docs.google.com/")
  );
}

function documentStoragePath(document: any) {
  const filePath = String(document?.file_path || "").trim();
  const fileUrl = String(document?.file_url || "").trim();

  if (isGoogleDriveUrl(fileUrl) || isGoogleDriveUrl(filePath)) {
    return "";
  }

  return normalizeStoragePath(filePath || fileUrl);
}

function debitDocumentOwned(document: any, note: any) {
  const path = documentStoragePath(document);
  return !path || path.startsWith(`${note.organization_id}/pending/${note.id}/`);
}

function mimeTypeFromFileName(fileName: string) {
  const extension = fileName.split(".").pop()?.toLowerCase();

  switch (extension) {
    case "jpg":
    case "jpeg":
      return "image/jpeg";
    case "png":
      return "image/png";
    case "pdf":
      return "application/pdf";
    case "xlsx":
      return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    case "xls":
      return "application/vnd.ms-excel";
    case "docx":
      return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    case "doc":
      return "application/msword";
    default:
      return "application/octet-stream";
  }
}

async function readApprovalAction(request: Request) {
  const body = await request.json().catch(() => ({}));
  const action = String(body.action || body.approval_status || "").trim();
  const rejectionReason = String(
    body.rejection_reason || body.rejectionReason || "",
  ).trim();

  return { action, rejectionReason };
}

async function readDeletionReason(request: Request) {
  const contentType = request.headers.get("content-type") || "";

  if (contentType.includes("application/json")) {
    const body = await request.json().catch(() => ({}));
    return String(body.deletion_reason || body.deletionReason || "").trim();
  }

  if (contentType.includes("multipart/form-data")) {
    const formData = await request.formData();
    return String(
      formData.get("deletion_reason") || formData.get("deletionReason") || "",
    ).trim();
  }

  if (contentType.includes("application/x-www-form-urlencoded")) {
    const formData = await request.formData();
    return String(
      formData.get("deletion_reason") || formData.get("deletionReason") || "",
    ).trim();
  }

  return "";
}

function isMissingRelationError(error: any) {
  const message = String(error?.message || "").toLowerCase();
  return (
    error?.code === "42P01" ||
    error?.code === "42703" ||
    error?.code === "PGRST204" ||
    error?.code === "PGRST205" ||
    message.includes("could not find") ||
    message.includes("does not exist")
  );
}

function logDebitNoteDeleteError(step: string, error: any) {
  console.error("[Debit Note DELETE]", step, {
    message: error?.message,
    code: error?.code,
    details: error?.details,
    hint: error?.hint,
    error,
  });
}

async function countDirectLinks(
  admin: ReturnType<typeof adminClient>,
  table: string,
  column: string,
  id: string,
) {
  const { count, error } = await admin
    .from(table)
    .select("id", { count: "exact", head: true })
    .eq(column, id);

  if (error) {
    if (isMissingRelationError(error)) return 0;
    throw error;
  }

  return count || 0;
}

async function cleanupDebitNote(
  admin: ReturnType<typeof adminClient>,
  debitNoteId?: string,
  uploadedPaths: string[] = [],
) {
  if (uploadedPaths.length > 0) {
    await admin.storage.from(DOCUMENT_BUCKET).remove(uploadedPaths);
  }

  if (debitNoteId) {
    await admin
      .from("debit_note_documents")
      .delete()
      .eq("debit_note_id", debitNoteId);
    await admin.from("debit_notes").delete().eq("id", debitNoteId);
  }
}

export async function GET(request: Request) {
  try {
    const auth = await requirePermission(request, MODULE_CODE, "view");
    if ("response" in auth) return auth.response;
    const admin = adminClient();
    const tenant = await resolveTenantContextForRequest(admin, request, auth.user);
    if (!tenant) return NextResponse.json({ error: "Tenant context could not be verified." }, { status: 403 });
    const { organizationScope, assignments } = await loadApprovalScope(admin, auth);
    const allowedWorkOrderIds = await loadAllowedWorkOrderIds(admin, organizationScope, assignments);
    if (allowedWorkOrderIds !== null && allowedWorkOrderIds.length === 0) {
      return NextResponse.json({ notes: [], work_orders: [], vendors: [] });
    }

    let notesQuery = admin
      .from("debit_notes")
      .select("id, organization_id, work_order_id, source_purchase_order_id, ra_bill_id, vendor_id, debit_note_number, debit_note_date, debit_note_type, reason, gross_amount, total_amount, status, approval_status, created_by_name, created_by_email, approved_by_name, approved_by_email, approved_at, created_at")
      .order("created_at", { ascending: false })
      .limit(500);
    if (organizationScope !== null) notesQuery = notesQuery.in("organization_id", organizationScope);
    const scopedNotesQuery = applyWorkOrderScope(notesQuery, allowedWorkOrderIds);
    if (!scopedNotesQuery) return NextResponse.json({ notes: [], work_orders: [], vendors: [] });
    const { data: notes, error: notesError } = await scopedNotesQuery;
    if (notesError) throw notesError;

    const loadedNotes = notes || [];
    const workOrderIds = Array.from(new Set(loadedNotes.map((note: any) => note.work_order_id).filter(Boolean)));
    const vendorIds = Array.from(new Set(loadedNotes.map((note: any) => note.vendor_id).filter(Boolean)));
    const [{ data: workOrders, error: workOrdersError }, { data: vendors, error: vendorsError }] = await Promise.all([
      workOrderIds.length ? admin.from("work_orders").select("id, wo_number, company_id, site_id").in("id", workOrderIds) : Promise.resolve({ data: [], error: null }),
      vendorIds.length ? admin.from("vendors").select("id, vendor_name").in("id", vendorIds) : Promise.resolve({ data: [], error: null }),
    ]);
    if (workOrdersError) throw workOrdersError;
    if (vendorsError) throw vendorsError;
    return NextResponse.json({ notes: loadedNotes, work_orders: workOrders || [], vendors: vendors || [] });
  } catch {
    return NextResponse.json({ error: "Could not load Debit Notes." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requirePermission(request, MODULE_CODE, "add");

    if ("response" in auth) {
      return auth.response;
    }

    const formData = await request.formData();
    const workOrderId = String(formData.get("work_order_id") || "").trim();
    let vendorId = String(formData.get("vendor_id") || "").trim();
    const raBillId = String(formData.get("ra_bill_id") || "").trim();
    const debitNoteNumber = String(
      formData.get("debit_note_number") || "",
    ).trim();
    const debitNoteDate = String(formData.get("debit_note_date") || "").trim();
    const debitNoteType = String(formData.get("debit_note_type") || "").trim();
    const reason = String(formData.get("reason") || "").trim();
    const grossAmount = Number(formData.get("gross_amount") || 0);
    const files = formData
      .getAll("attachments")
      .filter((item): item is File => item instanceof File && item.size > 0);

    if (!workOrderId) {
      return NextResponse.json(
        { error: "Work Order is required." },
        { status: 400 },
      );
    }

    if (!debitNoteNumber) {
      return NextResponse.json(
        { error: "Debit Note Number is required." },
        { status: 400 },
      );
    }

    if (!debitNoteDate) {
      return NextResponse.json(
        { error: "Debit Note Date is required." },
        { status: 400 },
      );
    }

    if (!debitNoteType) {
      return NextResponse.json(
        { error: "Debit Note Type is required." },
        { status: 400 },
      );
    }

    if (!Number.isFinite(grossAmount) || grossAmount <= 0) {
      return NextResponse.json(
        { error: "Gross amount is required." },
        { status: 400 },
      );
    }

    if (!reason) {
      return NextResponse.json(
        { error: "Reason is required." },
        { status: 400 },
      );
    }

    const admin = adminClient();
    const tenant = await resolveTenantContextForRequest(admin, request, auth.user);
    if (!tenant) return NextResponse.json({ error: "Tenant context could not be verified." }, { status: 403 });

    const { data: workOrder, error: workOrderError } = await admin
      .from("work_orders")
      .select(
        "id, organization_id, company_id, site_id, wo_number, status, approval_status",
      )
      .eq("id", workOrderId)
      .maybeSingle();

    if (workOrderError) throw workOrderError;

    if (!workOrder) {
      return NextResponse.json(
        { error: "Selected Work Order was not found." },
        { status: 404 },
      );
    if (!tenant || !workOrder || tenant!.organizationId !== workOrder!.organization_id || (tenant!.companyAccess.length > 0 && !tenant!.companyAccess.includes(workOrder!.company_id)) || (tenant!.siteAccess.length > 0 && !tenant!.siteAccess.includes(workOrder!.site_id))) return NextResponse.json({ error: "Work Order is outside the verified tenant or assignment scope." }, { status: 403 });
    }

    const workOrderStatus = String(workOrder.status || "")
      .trim()
      .toLowerCase();
    const workOrderApprovalStatus = String(workOrder.approval_status || "")
      .trim()
      .toLowerCase();

    if (
      workOrderStatus !== "active" ||
      !["pending", "approved"].includes(workOrderApprovalStatus)
    ) {
      return NextResponse.json(
        {
          error:
            "This Work Order is suspended and cannot accept new transactions.",
        },
        { status: 400 },
      );
    }

    const organizationScope = await loadActorOrganizationScope(admin, auth);

    if (!isInOrganizationScope(organizationScope, workOrder.organization_id)) {
      return NextResponse.json(
        { error: "You do not have access to this organization." },
        { status: 403 },
      );
    }

    if (raBillId) {
      const { data: raBill, error: raBillError } = await admin
        .from("ra_bills")
        .select("id, organization_id, work_order_id")
        .eq("id", raBillId)
        .maybeSingle();

      if (raBillError) throw raBillError;

      if (!raBill) {
        return NextResponse.json(
          { error: "Selected RA Bill was not found." },
          { status: 404 },
        );
      }

      if (
        raBill.organization_id !== workOrder.organization_id ||
        raBill.work_order_id !== workOrderId ||
        !isInOrganizationScope(organizationScope, raBill.organization_id)
      ) {
        return NextResponse.json(
          { error: "Selected RA Bill is not available for this Work Order." },
          { status: 403 },
        );
      }
    }

    let vendorLinkQuery = admin
      .from("work_order_vendors")
      .select("id, vendor_id, is_primary")
      .eq("work_order_id", workOrderId);

    if (vendorId) {
      vendorLinkQuery = vendorLinkQuery.eq("vendor_id", vendorId);
    }

    const { data: vendorLinks, error: vendorLinkError } =
      await vendorLinkQuery.order("is_primary", { ascending: false });

    if (vendorLinkError) throw vendorLinkError;

    const vendorLink =
      vendorLinks?.find((link) => link.is_primary) || vendorLinks?.[0];

    if (!vendorLink) {
      return NextResponse.json(
        { error: "No vendor is linked to this Work Order." },
        { status: 400 },
      );
    }

    vendorId = vendorId || vendorLink.vendor_id;

    if (!vendorId) {
      return NextResponse.json(
        { error: "Vendor could not be found for this Work Order." },
        { status: 400 },
      );
    }

    const { data: existingDebitNotes, error: duplicateError } = await admin
      .from("debit_notes")
      .select("id, debit_note_number, approval_status")
      .eq("organization_id", workOrder.organization_id);

    if (duplicateError) throw duplicateError;

    const duplicate = (existingDebitNotes || []).find(
      (note) =>
        normalized(String(note.debit_note_number || "")) ===
          normalized(debitNoteNumber) &&
        normalized(String(note.approval_status || "")) !== "rejected",
    );

    if (duplicate) {
      return NextResponse.json(
        { error: "Debit Note number already exists." },
        { status: 409 },
      );
    }

    const userEmail = auth.user.email || "platform.owner@mrc.local";
    const userName =
      auth.user.user_metadata?.full_name ||
      auth.user.user_metadata?.name ||
      userEmail ||
      "Platform Owner";

    const roundedGross = Math.round(grossAmount);

    let debitNoteId = "";
    const uploadedPaths: string[] = [];

    try {
      const { data: debitNote, error: debitNoteError } = await admin
        .from("debit_notes")
        .insert({
          organization_id: workOrder.organization_id,
          work_order_id: workOrderId,
          ra_bill_id: raBillId || null,
          vendor_id: vendorId,
          debit_note_number: debitNoteNumber,
          debit_note_date: debitNoteDate,
          debit_note_type: debitNoteType,
          reason,
          gross_amount: roundedGross,
          gst_amount: 0,
          total_amount: roundedGross,
          status: "Draft",
          approval_status: "Pending",
          created_by_name: userName,
          created_by_email: userEmail,
        })
        .select("id")
        .single();

      if (debitNoteError) throw debitNoteError;

      debitNoteId = debitNote.id;

      for (const file of files) {
        const fileBuffer = Buffer.from(await file.arrayBuffer());
        const optimizedFile = await optimizeUploadFile(
          fileBuffer,
          file.type || "application/octet-stream",
          file.name,
        );
        const filePath = `${workOrder.organization_id}/pending/${debitNote.id}/${Date.now()}-${safeFileName(
          file.name,
        )}`;

        const { error: uploadError } = await admin.storage
          .from(DOCUMENT_BUCKET)
          .upload(filePath, optimizedFile.buffer, {
            contentType: optimizedFile.mimeType || "application/octet-stream",
            upsert: false,
          });

        if (uploadError) throw uploadError;

        uploadedPaths.push(filePath);
        await trackDisposableProcurementStorageObject(admin, workOrder.organization_id, DOCUMENT_BUCKET, filePath);

        const { error: documentError } = await admin
          .from("debit_note_documents")
          .insert({
            organization_id: workOrder.organization_id,
            debit_note_id: debitNote.id,
            file_name: file.name,
            file_url: filePath,
          });

        if (documentError) throw documentError;
      }

      try {
        await recordAuditEvent(
          admin,
          auth.user,
          {
            organizationId: workOrder.organization_id,
            companyId: workOrder.company_id,
            siteId: workOrder.site_id,
            moduleCode: MODULE_CODE,
            entityType: "debit_note",
            recordId: debitNote.id,
            recordNumber: debitNoteNumber,
            parentEntityType: "work_order",
            parentRecordId: workOrderId,
            action: "create",
            actionCategory: "create",
            activityLabel: "Created Debit Note",
            description: `Created Debit Note ${debitNoteNumber}.`,
            workflowStage: "Pending Approval",
            reason,
            newValues: {
              id: debitNote.id,
              debit_note_number: debitNoteNumber,
              debit_note_date: debitNoteDate,
              debit_note_type: debitNoteType,
              work_order_id: workOrderId,
              work_order_number: workOrder.wo_number,
              ra_bill_id: raBillId || null,
              vendor_id: vendorId,
              reason,
              gross_amount: roundedGross,
              gst_amount: 0,
              total_amount: roundedGross,
              status: "Draft",
              approval_status: "Pending",
              attachment_count: uploadedPaths.length,
            },
          },
          request,
        );
      } catch (auditError) {
        console.error(
          "[Commercial Audit] Debit Note create audit failed",
          auditError,
        );
      }

      return NextResponse.json({ id: debitNote.id });
    } catch (error) {
      await cleanupDebitNote(admin, debitNoteId, uploadedPaths);
      throw error;
    }
  } catch (error: any) {
    console.error("[Debit Note POST] Failed to create Debit Note", {
      message: error?.message,
      code: error?.code,
      details: error?.details,
      hint: error?.hint,
    });

    const friendlyDuplicate = duplicateErrorMessage(error);

    if (friendlyDuplicate) {
      return NextResponse.json({ error: friendlyDuplicate }, { status: 409 });
    }

    const message = String(error?.message || "");
    const friendlyMessage = message.includes("file_path")
      ? "Failed to save Debit Note attachment metadata. Please contact support."
      : message || "Failed to create Debit Note.";

    return NextResponse.json({ error: friendlyMessage }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const fail = (message: string, status = 500, details?: any) => {
    if (details) {
      console.error("[Debit Note APPROVAL]", message, details);
    }

    return NextResponse.json({ error: message, details }, { status });
  };

  const { searchParams } = new URL(request.url);
  const debitNoteId = searchParams.get("debit_note_id")?.trim() || "";

  if (!debitNoteId) {
    return fail("debit_note_id is required.", 400);
  }

  const { action, rejectionReason } = await readApprovalAction(request);
  const normalizedAction = action.toLowerCase();

  if (!["approved", "rejected"].includes(normalizedAction)) {
    return fail("Approval action must be Approved or Rejected.", 400);
  }

  if (normalizedAction === "rejected" && rejectionReason.length < 10) {
    return fail("Reason must be at least 10 characters for Reject.", 400);
  }

  const auth = await requirePermission(
    request,
    "ra_approval",
    normalizedAction === "approved" ? "approve" : "reject",
  );

  if ("response" in auth) {
    return auth.response;
  }

  const admin = adminClient();
  const tenant = await resolveTenantContextForRequest(admin, request, auth.user);
  if (!tenant) return fail("Tenant context could not be verified.", 403);
  const { data: debitNote, error: debitNoteError } = await admin
    .from("debit_notes")
    .select("*")
    .eq("id", debitNoteId)
    .maybeSingle();

  if (debitNoteError) {
    return fail("Failed to load Debit Note.", 500, debitNoteError);
  }

  if (!debitNote) {
    return fail("Debit Note was not found.", 404);
  }
  if (tenant.organizationId !== debitNote.organization_id) return fail("Debit Note is outside the verified tenant.", 403);

  if (normalizedAction === "approved" && debitNote.source_purchase_order_id) {
    const { data: sourcePurchaseOrder, error: sourcePurchaseOrderError } = await admin
      .from("procurement_purchase_orders")
      .select("id,status,organization_id")
      .eq("id", debitNote.source_purchase_order_id)
      .eq("organization_id", debitNote.organization_id)
      .maybeSingle();
    if (sourcePurchaseOrderError) return fail("Failed to verify source Purchase Order.", 500, sourcePurchaseOrderError);
    if (!sourcePurchaseOrder || !["approved", "issued"].includes(String(sourcePurchaseOrder.status || "").toLowerCase())) {
      return fail("This contractor-recovery Debit Note cannot be approved until the linked Purchase Order is approved.", 409);
    }
  }

  const organizationScope = await loadActorOrganizationScope(admin, auth);

  if (!isInOrganizationScope(organizationScope, debitNote.organization_id)) {
    return fail("You do not have access to this organization.", 403);
  }

  const { data: documents, error: documentsError } = await admin
    .from("debit_note_documents")
    .select("*")
    .eq("debit_note_id", debitNoteId);

  if (documentsError) {
    return fail("Failed to load Debit Note documents.", 500, documentsError);
  }
  if ((documents || []).some((document: any) => !debitDocumentOwned(document, debitNote))) return fail("Debit Note document ownership could not be verified.", 403);

  const userEmail = auth.user.email || "";
  const userName =
    auth.user.user_metadata?.full_name ||
    auth.user.user_metadata?.name ||
    userEmail ||
    "HO User";
  const now = new Date().toISOString();

  if (normalizedAction === "approved") {
    const { data: driveFolder, error: driveFolderError } = await admin
      .from("work_order_drive_folders")
      .select("organization_id, debit_notes_folder_id")
      .eq("work_order_id", debitNote.work_order_id)
      .eq("organization_id", debitNote.organization_id)
      .maybeSingle();

    if (driveFolderError) {
      return fail(
        "Failed to load Work Order Drive folder.",
        500,
        driveFolderError,
      );
    }

    if (!driveFolder?.debit_notes_folder_id) {
      return fail(
        "Work Order Google Drive Debit Notes folder was not found.",
        400,
      );
    }

    for (const document of documents || []) {
      if (isGoogleDriveUrl(document.file_url)) {
        continue;
      }

      const tempPath = documentStoragePath(document);

      if (!tempPath) {
        return fail(
          `Temporary file path was not found for ${document.file_name || "attachment"}.`,
          400,
        );
      }

      const { data: fileBlob, error: downloadError } = await admin.storage
        .from(DOCUMENT_BUCKET)
        .download(tempPath);

      if (downloadError || !fileBlob) {
        return fail(
          "Failed to read temporary Debit Note attachment.",
          500,
          downloadError,
        );
      }

      const fileBuffer = Buffer.from(await fileBlob.arrayBuffer());
      const fileName = document.file_name || "debit-note-attachment";
      const optimizedFile = await optimizeUploadFile(
        fileBuffer,
        mimeTypeFromFileName(fileName),
        fileName,
      );
      const driveFile = await uploadDriveFile({
        organizationId: debitNote.organization_id,
        targetFolderId: driveFolder.debit_notes_folder_id,
        fileName,
        mimeType: optimizedFile.mimeType || mimeTypeFromFileName(fileName),
        base64: optimizedFile.buffer.toString("base64"),
      });

      const { error: documentUpdateError } = await admin
        .from("debit_note_documents")
        .update({
          file_name: driveFile.file_name || fileName,
          file_url: driveFile.file_url,
        })
        .eq("id", document.id);

      if (documentUpdateError) {
        return fail(
          "Failed to update Debit Note document after Google Drive upload.",
          500,
          documentUpdateError,
        );
      }

      const { error: storageDeleteError } = await admin.storage
        .from(DOCUMENT_BUCKET)
        .remove([tempPath]);

      if (storageDeleteError) {
        return fail(
          "Failed to delete temporary Debit Note attachment after Google Drive upload.",
          500,
          storageDeleteError,
        );
      }
    }

    const { error: approvalError } = await admin
      .from("debit_notes")
      .update({
        approval_status: "Approved",
        status: "Approved",
        approved_by_name: userName,
        approved_by_email: userEmail,
        approved_at: now,
      })
      .eq("id", debitNoteId)
      .eq("organization_id", debitNote.organization_id);

    if (approvalError) {
      return fail("Failed to approve Debit Note.", 500, approvalError);
    }

    try {
      await recordAuditEvent(
        admin,
        auth.user,
        {
          organizationId: debitNote.organization_id,
          moduleCode: MODULE_CODE,
          entityType: "debit_note",
          recordId: debitNote.id,
          recordNumber: debitNote.debit_note_number,
          parentEntityType: "work_order",
          parentRecordId: debitNote.work_order_id,
          action: "approve",
          actionCategory: "workflow",
          activityLabel: "Approved Debit Note",
          description: `Approved Debit Note ${debitNote.debit_note_number}.`,
          workflowStage: "Approved",
          oldValues: {
            status: debitNote.status,
            approval_status: debitNote.approval_status,
          },
          newValues: {
            status: "Approved",
            approval_status: "Approved",
            approved_by_name: userName,
            approved_by_email: userEmail,
            approved_at: now,
          },
        },
        request,
      );
    } catch (auditError) {
      console.error(
        "[Commercial Audit] Debit Note approval audit failed",
        auditError,
      );
    }

    return NextResponse.json({ approved: true });
  }

  const { error: rejectionAuditError } = await admin
    .from("debit_note_rejections")
    .insert({
      organization_id: debitNote.organization_id,
      debit_note_id: debitNote.id,
      rejected_by_name: userName,
      rejected_by_email: userEmail,
      rejection_reason: rejectionReason,
      rejected_at: now,
    });

  if (rejectionAuditError) {
    return fail(
      "Failed to save Debit Note rejection reason.",
      500,
      rejectionAuditError,
    );
  }

  const tempPaths = Array.from(
    new Set((documents || []).map(documentStoragePath).filter(Boolean)),
  );
  const driveDocuments = (documents || []).filter((document) =>
    isGoogleDriveUrl(document.file_url),
  );

  if (tempPaths.length > 0) {
    const { error: storageDeleteError } = await admin.storage
      .from(DOCUMENT_BUCKET)
      .remove(tempPaths);

    if (storageDeleteError) {
      return fail(
        "Failed to delete temporary Debit Note attachments.",
        500,
        storageDeleteError,
      );
    }
  }

  if (driveDocuments.length > 0) {
    console.warn(
      "[Debit Note REJECTION] Google Drive deletion helper is not available; Drive files were not deleted.",
      {
        debit_note_id: debitNoteId,
        drive_files: driveDocuments.map((document) => ({
          id: document.id,
          file_name: document.file_name,
          file_path: document.file_path,
          file_url: document.file_url,
        })),
      },
    );
  }

  const { error: documentDeleteError } = await admin
    .from("debit_note_documents")
    .delete()
    .eq("debit_note_id", debitNoteId);

  if (documentDeleteError) {
    return fail(
      "Failed to delete rejected Debit Note document rows.",
      500,
      documentDeleteError,
    );
  }

  const { error: debitNoteDeleteError } = await admin
    .from("debit_notes")
    .delete()
    .eq("id", debitNoteId)
    .eq("organization_id", debitNote.organization_id);

  if (debitNoteDeleteError) {
    return fail(
      "Failed to delete rejected Debit Note.",
      500,
      debitNoteDeleteError,
    );
  }

  try {
    await recordAuditEvent(
      admin,
      auth.user,
      {
        organizationId: debitNote.organization_id,
        moduleCode: MODULE_CODE,
        entityType: "debit_note",
        recordId: debitNote.id,
        recordNumber: debitNote.debit_note_number,
        parentEntityType: "work_order",
        parentRecordId: debitNote.work_order_id,
        action: "reject",
        actionCategory: "workflow",
        activityLabel: "Rejected Debit Note",
        description: `Rejected Debit Note ${debitNote.debit_note_number}.`,
        workflowStage: "Rejected",
        reason: rejectionReason,
        oldValues: debitNote,
        relatedSnapshot: {
          debit_note_documents: documents || [],
        },
        fileSnapshot: {
          bucket: DOCUMENT_BUCKET,
          paths: tempPaths,
          drive_files_not_deleted: driveDocuments,
        },
      },
      request,
    );
  } catch (auditError) {
    console.error(
      "[Commercial Audit] Debit Note rejection audit failed",
      auditError,
    );
  }

  return NextResponse.json({
    rejected: true,
    deleted: true,
    drive_files_not_deleted: driveDocuments.length,
  });
}

export async function DELETE(request: Request) {
  const fail = (step: string, details: any, status = 500) => {
    logDebitNoteDeleteError(step, details);

    return NextResponse.json(
      {
        error: "Debit Note delete failed",
        step,
        details,
      },
      { status },
    );
  };

  let debitNoteId = "";
  let deletionReason = "";

  try {
    const { searchParams } = new URL(request.url);
    debitNoteId = searchParams.get("debit_note_id")?.trim() || "";
    deletionReason = await readDeletionReason(request);
  } catch (error) {
    return fail("parse_request", error);
  }

  if (!debitNoteId) {
    return fail(
      "parse_request",
      { message: "debit_note_id is required." },
      400,
    );
  }

  if (deletionReason.length < 10) {
    return fail(
      "parse_request",
      { message: "Deletion reason must be at least 10 characters." },
      400,
    );
  }

  const auth = await requireUser(request).catch((error) => ({
    error,
    status: 401,
  }));

  if ("error" in auth) {
    return fail("permission_check", auth.error, auth.status);
  }

  let admin: ReturnType<typeof adminClient>;

  try {
    admin = adminClient();
  } catch (error) {
    return fail("permission_check", error);
  }

  const tenant = await resolveTenantContextForRequest(admin, request, auth.user);
  if (!tenant) return fail("tenant_context", { message: "Tenant context could not be verified." }, 403);

  const permission = await requireDeletePermission(
    admin,
    auth.user,
    MODULE_CODE,
  ).catch((error) => ({
    error,
    status: 500,
  }));

  if ("error" in permission) {
    return fail("permission_check", permission.error, permission.status);
  }

  const { data: debitNote, error: debitNoteError } = await admin
    .from("debit_notes")
    .select("*")
    .eq("id", debitNoteId)
    .maybeSingle();

  if (debitNoteError) {
    return fail("fetch_debit_note", debitNoteError);
  }

  if (!debitNote) {
    return fail(
      "fetch_debit_note",
      { message: "Debit Note was not found." },
      404,
    );
  }
  if (tenant.organizationId !== debitNote.organization_id) return fail("fetch_debit_note", { message: "Debit Note is outside the verified tenant." }, 403);

  const organizationScope = await loadOrganizationScopeForUser(
    admin,
    auth.user.id,
  );

  if (!isInOrganizationScope(organizationScope, debitNote.organization_id)) {
    return fail(
      "fetch_debit_note",
      { message: "You do not have access to this organization." },
      403,
    );
  }

  const normalizedApprovalStatus = String(
    debitNote.approval_status || debitNote.status || "",
  )
    .trim()
    .toLowerCase();
  const isApprovedDebitNote = normalizedApprovalStatus === "approved";

  let documents: any[] = [];
  const { data: documentData, error: documentsError } = await admin
    .from("debit_note_documents")
    .select("*")
    .eq("debit_note_id", debitNoteId);

  if (documentsError) {
    if (isMissingRelationError(documentsError)) {
      documents = [];
    } else {
      return fail("fetch_related_documents", documentsError);
    }
  } else {
    documents = documentData || [];
  }
  if (documents.some((document: any) => !debitDocumentOwned(document, debitNote))) return fail("fetch_related_documents", { message: "Debit Note document ownership could not be verified." }, 403);

  const paths = Array.from(
    new Set(documents.map(documentStoragePath).filter(Boolean)),
  );

  if (paths.length > 0) {
    const { error: storageError } = await admin.storage
      .from(DOCUMENT_BUCKET)
      .remove(paths);

    if (storageError) {
      return fail("delete_storage_files", storageError);
    }
  }

  if (documents.length > 0) {
    const { error: documentDeleteError } = await admin
      .from("debit_note_documents")
      .delete()
      .eq("debit_note_id", debitNoteId);

    if (documentDeleteError) {
      return fail("delete_document_rows", documentDeleteError);
    }
  }

  const { error: debitNoteDeleteError } = await admin
    .from("debit_notes")
    .delete()
    .eq("id", debitNoteId)
    .eq("organization_id", debitNote.organization_id);

  if (debitNoteDeleteError) {
    return fail("delete_debit_note", debitNoteDeleteError);
  }

  try {
    await recordAuditEvent(
      admin,
      auth.user,
      {
        organizationId: debitNote.organization_id,
        moduleCode: MODULE_CODE,
        entityType: "debit_note",
        recordId: debitNote.id,
        recordNumber: debitNote.debit_note_number,
        parentEntityType: "work_order",
        parentRecordId: debitNote.work_order_id,
        action: "delete",
        actionCategory: "delete",
        activityLabel: "Deleted Debit Note",
        description: `Deleted Debit Note ${debitNote.debit_note_number}.`,
        reason: deletionReason,
        oldValues: debitNote,
        relatedSnapshot: {
          debit_note_documents: documents,
        },
        fileSnapshot: {
          bucket: DOCUMENT_BUCKET,
          paths,
        },
        deleteSnapshot: {
          documentType: "Debit Note",
          documentId: debitNote.id,
          documentNumber: debitNote.debit_note_number,
          deletionReason,
          recordSnapshot: debitNote,
          relatedSnapshot: {
            debit_note_documents: documents,
          },
          fileSnapshot: {
            bucket: DOCUMENT_BUCKET,
            paths,
          },
        },
      },
      request,
    );
  } catch (auditError) {
    console.error(
      "[Commercial Audit] Debit Note delete audit failed",
      auditError,
    );
  }

  return NextResponse.json({
    deleted: true,
    deleted_storage_files: paths.length,
    audited: true,
    approved_delete: isApprovedDebitNote,
  });
}
