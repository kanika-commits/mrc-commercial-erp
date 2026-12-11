import { NextResponse } from "next/server";
import { requirePlatformOwner, platformAdminClient } from "@/lib/serverPlatform";

export async function GET(request: Request) {
  try {
    const access = await requirePlatformOwner(request);
    if ("response" in access) return access.response;

    const result = await platformAdminClient()
      .from("organizations")
      .select("id, name, code")
      .eq("status", "active")
      .order("name");
    if (result.error) throw result.error;
    return NextResponse.json({ organizations: result.data || [] });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Failed to load organizations." }, { status: 500 });
  }
}
