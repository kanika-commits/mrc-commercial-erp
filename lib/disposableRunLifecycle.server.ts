export async function registerCoordinatedDisposableRun(
  admin: any,
  args: { organizationId: string; runId: string; authUserId: string },
) {
  const organization = await admin.from("organizations")
    .select("id,code,status,is_disposable_test,disposable_test_run_id,disposable_test_status")
    .eq("id", args.organizationId).maybeSingle();
  if (organization.error) throw organization.error;
  const current = organization.data;
  if (!current || current.status !== "active" || !/^SITEQUBE_TEST_[A-Z0-9_-]+$/.test(String(current.code || ""))) {
    throw new Error("Only an explicitly named active disposable clone may start a run.");
  }
  if (current.is_disposable_test && current.disposable_test_status !== "cleaned" && current.disposable_test_run_id !== args.runId) {
    throw new Error("Organization already has another disposable test run.");
  }

  const hr = await admin.from("disposable_hr_labour_test_runs").upsert({
    run_id: args.runId, organization_id: args.organizationId, auth_user_id: args.authUserId, status: "active",
  }, { onConflict: "run_id,organization_id" });
  if (hr.error) throw hr.error;
  let procurementInserted = false;
  try {
    const procurement = await admin.from("disposable_procurement_test_runs").upsert({
      run_id: args.runId, organization_id: args.organizationId, auth_user_id: args.authUserId, status: "active",
    }, { onConflict: "run_id,organization_id" });
    if (procurement.error) throw procurement.error;
    procurementInserted = true;
    const marker = await admin.from("organizations").update({
      is_disposable_test: true, disposable_test_run_id: args.runId,
      disposable_test_auth_user_id: args.authUserId, disposable_test_status: "active",
    }).eq("id", args.organizationId);
    if (marker.error) throw marker.error;
    return { ...args, status: "active" as const };
  } catch (error) {
    if (procurementInserted) {
      await admin.from("disposable_procurement_test_runs").delete().eq("run_id", args.runId).eq("organization_id", args.organizationId);
    }
    throw error;
  }
}
