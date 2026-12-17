import { describe, expect, it } from "vitest";
import fs from "node:fs";

describe("System Activity availability boundaries", () => {
  it("treats only a genuinely missing deleted-record relation as optional", async () => {
    const { isMissingDeletedRecordsAudit } = await import("../../app/api/admin/activity/route.ts");
    expect(isMissingDeletedRecordsAudit({ code: "PGRST205", message: "Could not find the table deleted_records_audit" })).toBe(true);
    expect(isMissingDeletedRecordsAudit({ code: "42P01", message: 'relation "deleted_records_audit" does not exist' })).toBe(true);
    expect(isMissingDeletedRecordsAudit({ code: "42501", message: "permission denied" })).toBe(false);
    expect(isMissingDeletedRecordsAudit({ code: "57014", message: "statement timeout" })).toBe(false);
  });

  it("refreshes presence within the explicitly selected organization", () => {
    const page = fs.readFileSync(new URL("../../app/admin/activity/page.tsx", import.meta.url), "utf8");
    expect(page).toContain('new URLSearchParams({ mode: "presence", organization_id: organizationId })');
  });
});
