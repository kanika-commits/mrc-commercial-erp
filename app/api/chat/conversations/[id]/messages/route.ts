import { NextResponse } from "next/server";
import { activeOrgMember, chatContext } from "@/lib/chat.server";

async function conversationMember(request: Request, id: string, action: "view" | "send") {
  const access = await chatContext(request, action);
  if ("response" in access) return access;
  const { context, organizationId, admin } = access;
  if (!(await activeOrgMember(admin, organizationId, context.user.id))) return { response: NextResponse.json({ error: "Active organization membership required." }, { status: 403 }) } as const;
  const { data, error } = await admin.from("chat_participants").select("conversation_id").eq("conversation_id", id).eq("organization_id", organizationId).eq("user_id", context.user.id).maybeSingle();
  if (error) throw error;
  if (!data) return { response: NextResponse.json({ error: "Conversation not found." }, { status: 404 }) } as const;
  return { context, organizationId, admin } as const;
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const access = await conversationMember(request, id, "view");
    if ("response" in access) return access.response;
    const { context, organizationId, admin } = access;
    const { data, error } = await admin.from("chat_messages").select("id,sender_user_id,body,created_at").eq("conversation_id", id).eq("organization_id", organizationId).order("created_at", { ascending: true });
    if (error) throw error;
    const { error: readError } = await admin.from("chat_participants").update({ last_read_at: new Date().toISOString() }).eq("conversation_id", id).eq("organization_id", organizationId).eq("user_id", context.user.id);
    if (readError) throw readError;
    return NextResponse.json({ messages: data || [] });
  } catch (error) {
    console.error("[chat] list messages failed", error);
    return NextResponse.json({ error: "Unable to load messages." }, { status: 500 });
  }
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const access = await conversationMember(request, id, "send");
    if ("response" in access) return access.response;
    const { context, organizationId, admin } = access;
    const body = await request.json().catch(() => ({}));
    const message = typeof body.body === "string" ? body.body.trim() : "";
    if (!message || message.length > 4000) return NextResponse.json({ error: "Message must contain 1 to 4000 characters." }, { status: 400 });
    const { data, error } = await admin.from("chat_messages").insert({ conversation_id: id, organization_id: organizationId, sender_user_id: context.user.id, body: message }).select("id,sender_user_id,body,created_at").single();
    if (error) throw error;
    const { error: updateError } = await admin.from("chat_conversations").update({ updated_at: new Date().toISOString() }).eq("id", id).eq("organization_id", organizationId);
    if (updateError) throw updateError;
    return NextResponse.json({ message: data }, { status: 201 });
  } catch (error) {
    console.error("[chat] send message failed", error);
    return NextResponse.json({ error: "Unable to send message." }, { status: 500 });
  }
}
