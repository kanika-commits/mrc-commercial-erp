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
    const conversationIds = (conversations || []).map((conversation: { id: string }) => conversation.id);
    const [{ data: participantRows, error: participantError }, { data: messageRows, error: messageError }] = await Promise.all([
      admin.from("chat_participants").select("conversation_id,user_id").eq("organization_id", organizationId).in("conversation_id", conversationIds),
      admin.from("chat_messages").select("conversation_id,sender_user_id,body,created_at").eq("organization_id", organizationId).in("conversation_id", conversationIds).order("created_at", { ascending: false }),
    ]);
    if (participantError) throw participantError;
    if (messageError) throw messageError;
    const participantIds = [...new Set((participantRows || []).map((row: { user_id: string }) => row.user_id))];
    const { data: profiles, error: profileError } = participantIds.length ? await admin.from("profiles").select("id,email,full_name").eq("status", "active").in("id", participantIds) : { data: [], error: null };
    if (profileError) throw profileError;
    const names = new Map((profiles || []).map((profile: { id: string; email: string | null; full_name: string | null }) => [profile.id, profile.full_name || profile.email || "Member"]));
    const lastRead = new Map((memberships || []).map((row: { conversation_id: string; last_read_at: string | null }) => [row.conversation_id, row.last_read_at]));
    const latest = new Map<string, { body: string; created_at: string }>();
    const unread = new Map<string, number>();
    for (const message of messageRows || []) {
      if (!latest.has(message.conversation_id)) latest.set(message.conversation_id, { body: message.body, created_at: message.created_at });
      const readAt = lastRead.get(message.conversation_id);
      if (message.sender_user_id !== userId && (!readAt || message.created_at > readAt)) unread.set(message.conversation_id, (unread.get(message.conversation_id) || 0) + 1);
    }
    return NextResponse.json({ conversations: (conversations || []).map((conversation: { id: string }) => {
      const rows = (participantRows || []).filter((row: { conversation_id: string }) => row.conversation_id === conversation.id);
      const last = latest.get(conversation.id);
      return { ...conversation, participants: rows.map((row: { user_id: string }) => names.get(row.user_id) || "Member"), participant_ids: rows.map((row: { user_id: string }) => row.user_id), unread_count: unread.get(conversation.id) || 0, last_message: last?.body || null, last_message_at: last?.created_at || null };
    }) });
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
