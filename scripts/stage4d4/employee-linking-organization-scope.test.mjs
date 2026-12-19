import { describe, expect, it } from "vitest";

import {
  loadEmployeeLinkOptions,
  validateEmployeeCanLinkToUser,
} from "../../app/api/admin/users/_employeeLinking.ts";

const rows = {
  hr_employees: [
    { id: "employee-a", organization_id: "org-a", employee_code: "A-1", employee_name: "A Employee", status: "active", department_id: null, site_id: null },
    { id: "employee-b", organization_id: "org-b", employee_code: "B-1", employee_name: "B Employee", status: "active", department_id: null, site_id: null },
  ],
  hr_employee_user_links: [],
};

function db() {
  return {
    from(table) {
      let data = (rows[table] || []).map((row) => ({ ...row }));
      const builder = {
        select() { return builder; },
        eq(column, value) { data = data.filter((row) => row[column] === value); return builder; },
        in(column, values) { data = data.filter((row) => values.includes(row[column])); return builder; },
        neq(column, value) { data = data.filter((row) => row[column] !== value); return builder; },
        order() { return builder; },
        maybeSingle() { return Promise.resolve({ data: data[0] || null, error: null }); },
        then(resolve, reject) { return Promise.resolve({ data, error: null }).then(resolve, reject); },
      };
      return builder;
    },
  };
}

describe("User Access employee organization scope", () => {
  it("returns only the explicitly selected organization employees", async () => {
    const options = await loadEmployeeLinkOptions(db(), null, "user-a", ["org-a"]);
    expect(options.map((employee) => employee.id)).toEqual(["employee-a"]);
  });

  it("rejects a foreign employee during link validation", async () => {
    const result = await validateEmployeeCanLinkToUser(db(), {
      employeeId: "employee-b",
      userId: "user-a",
      actorOrganizationIds: null,
      selectedOrganizationIds: ["org-a"],
    });
    expect(result).toMatchObject({ status: 404 });
  });
});
