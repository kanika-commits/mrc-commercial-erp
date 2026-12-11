import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { loadPermissionContext } from "@/lib/serverPermissions";

function adminClient() { return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!); }

function failure(fallback: string) {
  return NextResponse.json({ error: fallback }, { status: 500, headers: { "Cache-Control": "no-store" } });
}

async function notificationLifecycle(admin: any, notification: any, organizationId: string) {
  const id = notification.related_entity_id;
  const type = String(notification.notification_type || "").toLowerCase();
  const entityType = String(notification.related_entity_type || "").toLowerCase();
  const title = String(notification.title || "").toLowerCase();

  // Terminal payment decisions are historical alerts, not pending work. Keep
  // the audit row, but do not show it in the active notification feed.
  if (/(payment decision finalized|payment requisition rejected)/.test(title) || (type.includes("payment") && /(finalized|rejected|approved|completed|resolved|cancelled)/.test(title))) {
    return { resolved: true, deleted: false };
  }
  if (!id) return { resolved: false, deleted: false };

  const query = type === "work_order_submitted_for_approval"
    ? admin.from("work_orders").select("id,status,approval_status").eq("id", id).eq("organization_id", organizationId).maybeSingle()
    : type === "contractor_recovery_debit_note"
      ? admin.from("debit_notes").select("id,status,approval_status,is_deleted").eq("id", id).eq("organization_id", organizationId).maybeSingle()
      : type === "pilot_ra_bill_over_quantity_exception"
        ? admin.from("work_order_pilot_ra_bills").select("id,status,over_quantity_exception_status").eq("id", id).eq("organization_id", organizationId).maybeSingle()
        : type === "labour_attendance_sent_back"
          ? admin.from("labour_attendance_periods").select("id,status").eq("id", id).eq("organization_id", organizationId).maybeSingle()
          : entityType === "work_order"
            ? admin.from("work_orders").select("id,status,approval_status").eq("id", id).eq("organization_id", organizationId).maybeSingle()
            : entityType === "debit_note"
              ? admin.from("debit_notes").select("id,status,approval_status,is_deleted").eq("id", id).eq("organization_id", organizationId).maybeSingle()
              : entityType === "ra_bill"
                ? admin.from("ra_bills").select("id,status,approval_status").eq("id", id).eq("organization_id", organizationId).maybeSingle()
                : entityType === "labour_attendance_period"
                  ? admin.from("labour_attendance_periods").select("id,status").eq("id", id).eq("organization_id", organizationId).maybeSingle()
                  : null;
  if (!query) return { resolved: false, deleted: false };
  const result = await query;
  if (result.error) throw result.error;
  if (!result.data) return { resolved: false, deleted: true };
  const row = result.data;
  if (type === "work_order_submitted_for_approval" || entityType === "work_order") {
    return { resolved: !["pending", "submitted"].includes(String(row.approval_status || row.status || "").toLowerCase()), deleted: false };
  }
  if (type === "contractor_recovery_debit_note" || entityType === "debit_note") {
    return { resolved: Boolean(row.is_deleted) || String(row.status || "").toLowerCase() !== "draft", deleted: false };
  }
  if (type === "pilot_ra_bill_over_quantity_exception") {
    return { resolved: String(row.over_quantity_exception_status || "").toLowerCase() !== "pending", deleted: false };
  }
  return { resolved: String(row.status || "").toLowerCase() !== "reopened", deleted: false };
}

export async function GET(request: Request) {
  try {
    const auth = await loadPermissionContext(request);
    if ("response" in auth) return auth.response;
    const admin = adminClient();
    const tenant = auth.tenantContext;
    if (!tenant?.organizationId) return NextResponse.json({ error: "Tenant context could not be verified." }, { status: 403 });
    const organizationId = tenant.organizationId;
    const limit = Math.min(50, Math.max(1, Number(new URL(request.url).searchParams.get("limit") || 25)));
    // Scan a bounded window before lifecycle filtering so resolved historical
    // alerts cannot crowd newer pending alerts out of the response.
    const scanLimit = Math.min(200, Math.max(limit, limit * 4));
    const { data, error } = await admin.from("user_notifications").select("id, notification_type, title, message, target_url, related_entity_type, related_entity_id, is_read, read_at, created_at").eq("recipient_user_id", auth.user.id).eq("organization_id", organizationId).order("created_at", { ascending: false }).limit(scanLimit);
    if (error) throw error;
    const states = await Promise.all(
      (data || []).map((notification) => notificationLifecycle(admin, notification, organizationId)),
    );
    const notifications = [] as any[];
    for (let index = 0; index < (data || []).length; index += 1) {
      const notification = (data || [])[index];
      const state = states[index];
      if (!state.resolved && !state.deleted) notifications.push(notification);
    }
    return NextResponse.json({ notifications: notifications.slice(0, limit) });
  } catch { return failure("Failed to load notifications."); }
}

export async function PATCH(request: Request) {
  try {
    const auth = await loadPermissionContext(request);
    if ("response" in auth) return auth.response;
    const admin = adminClient();
    const tenant = auth.tenantContext;
    if (!tenant?.organizationId) return NextResponse.json({ error: "Tenant context could not be verified." }, { status: 403 });
    const organizationId = tenant.organizationId;
    const payload = await request.json().catch(() => ({}));
    const id = String(payload.id || "").trim();
    if (!id) return NextResponse.json({ error: "Notification is required." }, { status: 400 });
    const { data, error } = await admin.from("user_notifications").update({ is_read: true, read_at: new Date().toISOString() }).eq("id", id).eq("recipient_user_id", auth.user.id).eq("organization_id", organizationId).select("id, target_url").maybeSingle();
    if (error) throw error;
    if (!data) return NextResponse.json({ error: "Notification not found." }, { status: 404 });
    return NextResponse.json({ notification: data });
  } catch { return failure("Failed to mark notification read."); }
}
