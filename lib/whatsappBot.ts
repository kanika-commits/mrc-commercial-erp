import crypto from "node:crypto";

export function verifyMetaSignature(body: string, signature: string | null, appSecret: string) {
  if (!signature?.startsWith("sha256=") || !appSecret) return false;
  const expected = `sha256=${crypto.createHmac("sha256", appSecret).update(body).digest("hex")}`;
  const a = Buffer.from(signature), b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
export function normalizeWhatsAppPhone(value: unknown) { return String(value || "").replace(/[^0-9]/g, ""); }
export type WhatsAppCommand = { kind: "purchase_orders" } | { kind: "work_order"; number: string } | { kind: "attendance"; site: string };
export function parseWhatsAppCommand(input: unknown): WhatsAppCommand | null {
  const text = String(input || "").trim().replace(/\s+/g, " ");
  if (/^(show\s+)?latest\s+purchase\s+orders?$/i.test(text)) return { kind: "purchase_orders" };
  const wo = text.match(/^(?:check\s+)?work\s+order\s+status\s+(.+)$/i);
  if (wo?.[1]) return { kind: "work_order", number: wo[1].trim() };
  const attendance = text.match(/^(?:show\s+)?today'?s\s+attendance\s+(?:for\s+)?(?:site\s+)?(.+)$/i);
  if (attendance?.[1]) return { kind: "attendance", site: attendance[1].trim() };
  return null;
}
export function formatRows(title: string, rows: any[], formatter: (row: any) => string) { return !rows.length ? `${title}\nNo records found.` : `${title}\n${rows.map((row, index) => `${index + 1}. ${formatter(row)}`).join("\n")}`; }
export async function executeWhatsAppCommand(admin: any, organizationId: string, command: WhatsAppCommand) {
  if (command.kind === "purchase_orders") { const result = await admin.from("procurement_purchase_orders").select("po_number,status,po_date").eq("organization_id", organizationId).order("created_at", { ascending: false }).limit(5); if (result.error) throw result.error; return formatRows("Latest Purchase Orders", result.data || [], (row) => `${row.po_number || "-"} · ${row.status || "-"} · ${row.po_date || "-"}`); }
  if (command.kind === "work_order") { const result = await admin.from("work_orders").select("wo_number,status,approval_status,wo_date").eq("organization_id", organizationId).eq("wo_number", command.number).maybeSingle(); if (result.error) throw result.error; if (!result.data) return "Work Order not found in this organization."; return `Work Order ${result.data.wo_number}\nStatus: ${result.data.status || "-"}\nApproval: ${result.data.approval_status || "-"}\nDate: ${result.data.wo_date || "-"}`; }
  const result = await admin.from("labour_attendance").select("attendance_date,status,labour_worker_id,site_id").eq("organization_id", organizationId).eq("site_id", command.site).eq("attendance_date", new Date().toISOString().slice(0, 10)); if (result.error) throw result.error; return formatRows(`Today's Attendance · ${command.site}`, result.data || [], (row) => `${row.labour_worker_id || "Worker"} · ${row.status || "-"}`);
}
