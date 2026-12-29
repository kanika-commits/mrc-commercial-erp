import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { loadPermissionContext } from "@/lib/serverPermissions";
import { chatPreviewEnabled } from "@/lib/chatAvailability";

export const CHAT_PERMISSION = "chat";

export function canHardDeleteChatMessage(roleCodes: string[]) {
  return roleCodes.includes("platform_owner");
}

export async function chatContext(request: Request, action: "view" | "send") {
  if (!chatPreviewEnabled()) return { response: Response.json({ error: "Chat is not enabled for this Preview." }, { status: 403 }) } as const;
  const context = await loadPermissionContext(request);
  if ("response" in context) return context;
  const organizationId = context.tenantContext?.scope === "organization" ? context.tenantContext.organizationId : null;
  if (!organizationId) return { response: Response.json({ error: "Chat requires an organization workspace." }, { status: 403 }) } as const;
  if (!context.canAccessControlPlane || !context.roleCodes.includes("platform_owner")) {
    return { response: Response.json({ error: "Chat is restricted to active global Platform Owners." }, { status: 403 }) } as const;
  }
  return { context, organizationId, admin: createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!) } as const;
}

export async function activeOrgMember(admin: SupabaseClient, organizationId: string, userId: string) {
  const [{ data: membership, error: membershipError }, { data: assignment, error: assignmentError }] = await Promise.all([
    admin.from("organization_memberships").select("user_id").eq("organization_id", organizationId).eq("user_id", userId).eq("membership_status", "active").maybeSingle(),
    admin.from("user_access_assignments").select("user_id").eq("organization_id", organizationId).eq("user_id", userId).limit(1).maybeSingle(),
  ]);
  if (membershipError) throw membershipError;
  if (assignmentError) throw assignmentError;
  return Boolean(membership || assignment);
}
