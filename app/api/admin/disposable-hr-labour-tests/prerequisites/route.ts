import { NextResponse } from "next/server";
import { platformAdminClient, requirePlatformOwner } from "@/lib/serverPlatform";
import { prepareHrLabourLookups } from "@/lib/disposableHrLabourCleanup.server";

export async function POST(request: Request) {
  try {
    const access = await requirePlatformOwner(request);
    if ("response" in access) return access.response;
    const body = await request.json().catch(() => ({}));
    const organizationId = String(body.organization_id || "").trim();
    const runId = String(body.run_id || "").trim();
    if (!organizationId || !runId) return NextResponse.json({ error: "organization_id and run_id are required." }, { status: 400 });
    return NextResponse.json(await prepareHrLabourLookups(platformAdminClient(), organizationId, runId));
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Disposable HR/Labour prerequisite setup is unavailable." }, { status: 409 });
  }
}
