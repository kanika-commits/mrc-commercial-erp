import { NextResponse } from "next/server";
import { platformAdminClient, requirePlatformOwner } from "@/lib/serverPlatform";
import { HR_LABOUR_DISPOSABLE_FLAG, startHrLabourTest } from "@/lib/disposableHrLabourCleanup.server";
import { recordDisposableUserRecords } from "@/lib/disposableHrLabourUserTracking.server";

import { requirePreviewTestControls } from "@/lib/previewTestControls";

export async function POST(request: Request) {
  const previewGuard = requirePreviewTestControls();
  if (previewGuard) return previewGuard;
  try {
    const access = await requirePlatformOwner(request);
    if ("response" in access) return access.response;
    const body = await request.json().catch(() => ({}));
    const organizationId = String(body.organization_id || "").trim();
    const runId = String(body.run_id || "").trim();
    const requestedAuthUserId = String(body.auth_user_id || "").trim();
    if (!organizationId || !runId) return NextResponse.json({ error: "organization_id and run_id are required." }, { status: 400 });
    if (body.action === "add_site_assignment") {
      const siteId = String(body.site_id || "").trim();
      const companyId = String(body.company_id || "").trim() || null;
      if (!siteId) return NextResponse.json({ error: "site_id is required." }, { status: 400 });
      const admin = platformAdminClient();
      const run = await admin.from("disposable_hr_labour_test_runs").select("run_id,organization_id,auth_user_id,status").eq("run_id", runId).eq("organization_id", organizationId).maybeSingle();
      if (run.error) throw run.error;
      const authUserId = String(requestedAuthUserId || run.data?.auth_user_id || "").trim();
      if (!run.data || !authUserId || run.data.status !== "active") return NextResponse.json({ error: "The exact active disposable run could not be verified." }, { status: 409 });
      if (!requestedAuthUserId) return NextResponse.json({ error: "An explicit test user is required." }, { status: 400 });
      const profile = await admin.from("profiles").select("id,email,status").eq("id", authUserId).maybeSingle();
      if (profile.error) throw profile.error;
      if (!profile.data || profile.data.status !== "active" || !/^(runtime|siteqube\.runtime)\./i.test(String(profile.data.email || ""))) return NextResponse.json({ error: "The selected user is not an active Runtime G test user." }, { status: 409 });
      const site = await admin.from("sites").select("id,organization_id,company_id,status").eq("id", siteId).maybeSingle();
      if (site.error) throw site.error;
      if (!site.data || site.data.organization_id !== organizationId || site.data.status !== "active") return NextResponse.json({ error: "The site is not an active site owned by this disposable organization." }, { status: 409 });
      const effectiveCompanyId = companyId || site.data.company_id || null;
      const existing = await admin.from("user_access_assignments").select("id,company_id,site_id").eq("organization_id", organizationId).eq("user_id", authUserId).eq("site_id", siteId).maybeSingle();
      if (existing.error) throw existing.error;
      if (existing.data) return NextResponse.json({ organizationId, runId, authUserId, siteId, companyId: existing.data.company_id, assignmentId: existing.data.id, created: false, tracked: true });
      const inserted = await admin.from("user_access_assignments").insert({ user_id: authUserId, organization_id: organizationId, company_id: effectiveCompanyId, site_id: siteId }).select("id,company_id,site_id").single();
      if (inserted.error) throw inserted.error;
      await recordDisposableUserRecords(admin, { runId, organizationId, authUserId, records: [{ resourceType: "access_assignment", rowId: inserted.data.id, createdByRun: true, existedBefore: false }] });
      return NextResponse.json({ organizationId, runId, authUserId, siteId, companyId: inserted.data.company_id, assignmentId: inserted.data.id, created: true, tracked: true });
    }
    if (!requestedAuthUserId) return NextResponse.json({ error: "auth_user_id is required to start a disposable run." }, { status: 400 });
    const result = await startHrLabourTest(platformAdminClient(), organizationId, runId, requestedAuthUserId);
    return NextResponse.json({ ...result, status: "active", feature_flag: HR_LABOUR_DISPOSABLE_FLAG });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Disposable HR/Labour setup is unavailable." }, { status: 400 });
  }
}

export async function GET(request: Request) {
  const previewGuard = requirePreviewTestControls();
  if (previewGuard) return previewGuard;
  try {
    const access = await requirePlatformOwner(request);
    if ("response" in access) return access.response;
    const url = new URL(request.url);
    const organizationId = String(url.searchParams.get("organization_id") || "").trim();
    if (!organizationId) return NextResponse.json({ error: "organization_id is required." }, { status: 400 });
    const admin = platformAdminClient();
    const [runs, sites, memberships] = await Promise.all([
      admin.from("disposable_hr_labour_test_runs").select("run_id,organization_id,auth_user_id,status").eq("organization_id", organizationId).eq("status", "active"),
      admin.from("sites").select("id,site_name,site_code,company_id,status").eq("organization_id", organizationId).eq("status", "active").order("site_name"),
      admin.from("organization_memberships").select("user_id").eq("organization_id", organizationId),
    ]);
    for (const result of [runs, sites, memberships]) if (result.error) throw result.error;
    const userIds = (memberships.data || []).map((row: any) => row.user_id).filter(Boolean);
    const profiles = userIds.length ? await admin.from("profiles").select("id,email,full_name,status").in("id", userIds).eq("status", "active") : { data: [], error: null };
    if (profiles.error) throw profiles.error;
    const users = (profiles.data || []).filter((row: any) => /^(runtime|siteqube\.runtime)\./i.test(String(row.email || "")));
    return NextResponse.json({ organizationId, runs: runs.data || [], sites: sites.data || [], users });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Assignment options are unavailable." }, { status: 409 });
  }
}
