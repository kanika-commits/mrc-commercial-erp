import { describe, expect, it } from "vitest";

const { assertInvitationHost, organizationInvitationUrl } = await import("../../lib/organizationDriveInvitation.ts");

const domains = [
  { organization_id: "mrc", hostname: "mrc.example.test", status: "active", is_primary: true },
  { organization_id: "g", hostname: "g.example.test", status: "active", is_primary: true },
];

function admin() {
  return { from(table) {
    const rows = table === "organization_domains" ? domains : [];
    const query = { select() { return query; }, eq(key, value) { return Object.assign(query, { rows: query.rows.filter((row) => row[key] === value) }); }, maybeSingle() { return Promise.resolve({ data: query.rows[0] || null, error: null }); }, rows };
    return query;
  } };
}

describe("organization Drive invitation host binding", () => {
  it("routes MRC and G invitations to their verified primary domains", async () => {
    await expect(organizationInvitationUrl(admin(), "mrc", "mrc-token")).resolves.toBe("https://mrc.example.test/drive-connect/mrc-token");
    await expect(organizationInvitationUrl(admin(), "g", "g-token")).resolves.toBe("https://g.example.test/drive-connect/g-token");
  });

  it("accepts only the invited organization host", async () => {
    await expect(assertInvitationHost(admin(), "mrc", new Request("https://mrc.example.test/drive-connect/mrc-token"))).resolves.toBe("mrc.example.test");
    await expect(assertInvitationHost(admin(), "mrc", new Request("https://g.example.test/drive-connect/mrc-token"))).rejects.toThrow("different organization workspace");
    await expect(assertInvitationHost(admin(), "mrc", new Request("https://unknown.example.test/drive-connect/mrc-token"))).rejects.toThrow("different organization workspace");
  });

  it("rejects an unknown organization or unverified domain", async () => {
    await expect(organizationInvitationUrl(admin(), "unknown", "token")).rejects.toThrow("no verified primary domain");
    domains.push({ organization_id: "bad", hostname: "not a host", status: "active", is_primary: true });
    await expect(organizationInvitationUrl(admin(), "bad", "token")).rejects.toThrow("invalid verified domain");
  });
});
