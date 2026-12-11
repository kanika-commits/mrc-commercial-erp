import { NextResponse } from "next/server";
import { chatContext } from "@/lib/chat.server";

export async function GET(request: Request) {
  try {
    const access = await chatContext(request, "view");
    if ("response" in access) return access.response;
    const { context, organizationId, admin } = access;
    const userId = context.user.id;
    const { data: memberships, error: membershipError } = await admin.from("chat_participants").select("conversation_id,last_read_at").eq("organization_id", organizationId).eq("user_id", userId);
    if (membershipError) throw membershipError;
    const ids = (memberships || []).map((row: { conversation_id: string }) => row.conversation_id);
    if (!ids.length) return NextResponse.json({ conversations: [] });
    const { data: conversations, error } = await admin.from("chat_conversations").select("id,title,is_group,created_by,created_at,updated_at").eq("organization_id", organizationId).in("id", ids).order("updated_at", { ascending: false });
    if (error) throw error;
    const unread = await Promise.all((conversations || []).map(async (conversation: { id: string }) => {
      const lastRead = memberships?.find((row: { conversation_id: string }) => row.conversation_id === conversation.id)?.last_read_at;
      let query = admin.from("chat_messages").select("id", { count: "exact", head: true }).eq("organization_id", organizationId).eq("conversation_id", conversation.id).neq("sender_user_id", userId);
      if (lastRead) query = query.gt("created_at", lastRead);
      const result = await query;
      if (result.error) throw result.error;
      return [conversation.id, result.count || 0] as const;
    }));
    return NextResponse.json({ conversations: (conversations || []).map((conversation: { id: string }) => ({ ...conversation, unread_count: new Map(unread).get(conversation.id) || 0 })) });
  } catch (error) {
    console.error("[chat] list conversations failed", error);
    return NextResponse.json({ error: "Unable to load conversations." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const access = await chatContext(request, "send");
    if ("response" in access) return access.response;
    const { context, organizationId, admin } = access;
    const body = await request.json().catch(() => ({}));
    const requestedIds = Array.isArray(body.participant_ids) ? body.participant_ids.map(String) : [];
    const participantIds = [...new Set([context.user.id, ...requestedIds].filter(Boolean))];
    if (participantIds.length < 2) return NextResponse.json({ error: "Choose at least one other participant." }, { status: 400 });
    const { data: activeMembers, error: membersError } = await admin.from("organization_memberships").select("user_id").eq("organization_id", organizationId).eq("membership_status", "active").in("user_id", participantIds);
    if (membersError) throw membersError;
    if ((activeMembers || []).length !== participantIds.length) return NextResponse.json({ error: "Every participant must be an active member of this organization." }, { status: 400 });
    const { data: conversation, error } = await admin.from("chat_conversations").insert({ organization_id: organizationId, title: typeof body.title === "string" ? body.title.trim() || null : null, is_group: participantIds.length > 2, created_by: context.user.id }).select("id,title,is_group,created_by,created_at,updated_at").single();
    if (error) throw error;
    const { error: participantError } = await admin.from("chat_participants").insert(participantIds.map((userId) => ({ conversation_id: conversation.id, organization_id: organizationId, user_id: userId })));
    if (participantError) throw participantError;
    return NextResponse.json({ conversation }, { status: 201 });
  } catch (error) {
    console.error("[chat] create conversation failed", error);
    return NextResponse.json({ error: "Unable to create conversation." }, { status: 500 });
  }
}
