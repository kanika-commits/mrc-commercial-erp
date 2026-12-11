import { NextResponse } from "next/server";
import { chatContext } from "@/lib/chat.server";

export async function GET(request: Request) {
  try {
    const access = await chatContext(request, "view");
    if ("response" in access) return access.response;
    const { context, organizationId, admin } = access;
    const { data: memberships, error: membershipError } = await admin.from("organization_memberships").select("user_id").eq("organization_id", organizationId).eq("membership_status", "active");
    if (membershipError) throw membershipError;
    const ids = (memberships || []).map((row: { user_id: string }) => row.user_id).filter((id: string) => id !== context.user.id);
    if (!ids.length) return NextResponse.json({ people: [] });
    const { data, error } = await admin.from("profiles").select("id,email,full_name").eq("status", "active").in("id", ids).order("full_name", { ascending: true });
    if (error) throw error;
    return NextResponse.json({ people: data || [] });
  } catch (error) {
    console.error("[chat] list people failed", error);
    return NextResponse.json({ error: "Unable to load chat members." }, { status: 500 });
  }
}
