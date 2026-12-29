import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { loadPermissionContext } from "@/lib/serverPermissions";
import { chatPreviewEnabled } from "@/lib/chatAvailability";

export const CHAT_PERMISSION = "chat";

export async function chatContext(request: Request, action: "view" | "send") {
  if (!chatPreviewEnabled()) return { response: Response.json({ error: "Chat is not enabled for this Preview." }, { status: 403 }) } as const;
  const context = await loadPermissionContext(request);
  if ("response" in context) return context;
  const organizationId = context.tenantContext?.scope === "organization" ? context.tenantContext.organizationId : null;
  if (!organizationId) return { response: Response.json({ error: "Chat requires an organization workspace." }, { status: 403 }) } as const;
  const permitted = context.permissions.some((p) => p.allowed && p.module_code === CHAT_PERMISSION && (p.action_code === action || p.action_code === "admin"));
  if (!permitted) return { response: Response.json({ error: `You do not have permission to ${action} chat.` }, { status: 403 }) } as const;
  return { context, organizationId, admin: createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!) } as const;
}

export async function activeOrgMember(admin: SupabaseClient, organizationId: string, userId: string) {
  const { data, error } = await admin.from("organization_memberships").select("user_id").eq("organization_id", organizationId).eq("user_id", userId).eq("membership_status", "active").maybeSingle();
  if (error) throw error;
  return Boolean(data);
}
