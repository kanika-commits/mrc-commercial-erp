import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requirePlatformOwner } from "@/lib/serverPlatform";

function adminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  if (!key) throw new Error("Missing SUPABASE_SERVICE_ROLE_KEY.");
  return createClient(url, key);
}

export async function GET(request: Request) {
  const startedAt = Date.now();
  const devLog = (event: string, detail: Record<string, unknown> = {}) => {
    if (process.env.NODE_ENV === "development") console.debug(`[dev-orgs-api] ${event}`, { ms: Date.now() - startedAt, ...detail });
  };
  devLog("start", { hasAuthorization: request.headers.has("authorization") });
  try {
    const access = await requirePlatformOwner(request);
    if ("response" in access) return access.response;
    const admin = adminClient();
    let organizationsQuery = admin.from("organizations").select("id, name, code, status, created_at").order("created_at", { ascending: false });
    const { data: organizations, error } = await organizationsQuery;
    if (error) throw error;
    const ids = (organizations || []).map((row: any) => row.id).filter(Boolean);
    const companies = ids.length ? await admin.from("companies").select("id, organization_id").in("organization_id", ids) : { data: [], error: null };
    // Phase 1 intentionally installs only the control plane. Company counts are
    // optional decoration for this Platform Owner list and must not make an
    // otherwise valid organization unreadable before the Companies module is
    // installed. Preserve all non-schema errors.
    if (companies.error && !["42P01", "PGRST205"].includes(companies.error.code)) throw companies.error;
    const counts = new Map<string, number>();
    (companies.data || []).forEach((row: any) => counts.set(row.organization_id, (counts.get(row.organization_id) || 0) + 1));
    devLog("success", { count: organizations?.length || 0 });
    return NextResponse.json({ organizations: (organizations || []).map((row: any) => ({ ...row, company_count: counts.get(row.id) || 0 })) });
  } catch (error: any) {
    devLog("failure", { message: error?.message || "unknown" });
    return NextResponse.json({ error: error.message || "Could not load organizations." }, { status: 500 });
  }
}
