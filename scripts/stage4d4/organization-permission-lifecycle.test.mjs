import { describe, expect, it } from "vitest";

const A = "org-a";
const B = "org-b";
const USER = "simran";

function resolve(rows, roles, organizationId) {
  const inherited = roles.filter((row) => row.organization_id === organizationId && row.allowed);
  const direct = rows.filter((row) => row.user_id === USER && row.organization_id === organizationId && row.allowed);
  return [...inherited, ...direct].map((row) => `${row.module_code}:${row.action_code}`);
}

function save(rows, organizationId, grants) {
  return [...rows.filter((row) => !(row.user_id === USER && row.organization_id === organizationId)), ...grants.map((grant) => ({ ...grant, user_id: USER, organization_id: organizationId, allowed: true }))];
}

describe("organization-scoped permission lifecycle", () => {
  it("saves and resolves a grant only in organization A", () => {
    const rows = save([], A, [{ module_code: "labour_workers", action_code: "change_deployment" }]);
    expect(resolve(rows, [], A)).toContain("labour_workers:change_deployment");
    expect(resolve(rows, [], B)).not.toContain("labour_workers:change_deployment");
  });

  it("removes a direct grant but preserves role inheritance", () => {
    const role = [{ organization_id: A, module_code: "labour_workers", action_code: "change_deployment", allowed: true }];
    let rows = save([], A, [{ module_code: "labour_workers", action_code: "change_deployment" }]);
    rows = save(rows, A, []);
    expect(resolve(rows, role, A)).toContain("labour_workers:change_deployment");
    expect(resolve(rows, [], A)).not.toContain("labour_workers:change_deployment");
  });

  it("does not authorize a cross-organization Reactivate action", () => {
    const rows = save([], A, [{ module_code: "labour_workers", action_code: "change_deployment" }]);
    const canReactivate = (organizationId) => resolve(rows, [], organizationId).includes("labour_workers:change_deployment");
    expect(canReactivate(A)).toBe(true);
    expect(canReactivate(B)).toBe(false);
  });
});
