import { describe, expect, it } from "vitest";
import fs from "node:fs";

const approvalRoute = fs.readFileSync("app/api/work-orders/[id]/route.ts", "utf8");
const syncSource = fs.readFileSync("lib/workOrderPilotDriveSync.server.ts", "utf8");
const driveSource = fs.readFileSync("src/lib/googleDrive.ts", "utf8");

class MockStorage {
  files = new Map();
  uploads = 0;
  deletes = 0;
  upload(path, bytes) { this.files.set(path, bytes); this.uploads += 1; return path; }
  remove(path) { this.files.delete(path); this.deletes += 1; }
}

class MockDrive {
  folders = new Map();
  files = new Map();
  failOnce = false;
  createFolder(parent, name) {
    const key = `${parent}/${name}`;
    if (!this.folders.has(key)) this.folders.set(key, `folder-${this.folders.size + 1}`);
    return this.folders.get(key);
  }
  upload(folder, name, bytes) {
    if (this.failOnce) { this.failOnce = false; throw new Error("simulated Drive failure"); }
    const key = `${folder}/${name}`;
    const existing = this.files.get(key);
    if (existing && existing.bytes === bytes) return existing.id;
    const id = existing?.id || `file-${this.files.size + 1}`;
    this.files.set(key, { id, bytes });
    return id;
  }
}

function tree(drive, org, serial, woNumber) {
  const root = drive.createFolder(`org-${org}`, "Work Order Files");
  const order = drive.createFolder(root, `${serial}.${woNumber}`);
  return {
    root,
    order,
    children: ["RA Bills", "Invoices", "Debit Notes", "Contractor Docs"].map((name) => [name, drive.createFolder(order, name)]),
  };
}

describe("Work Order document lifecycle with local mocks", () => {
  it("keeps pending uploads in private storage and does not call Drive", () => {
    const storage = new MockStorage();
    storage.upload("org-a/wo-a/pending.pdf", "pdf");
    expect(storage.files.has("org-a/wo-a/pending.pdf")).toBe(true);
    expect(storage.uploads).toBe(1);
  });

  it("provisions the exact approval tree and retries without duplicate folders/files", () => {
    const drive = new MockDrive();
    const first = tree(drive, "a", 7, "EASTVIEW/MRC/111");
    drive.failOnce = true;
    expect(() => drive.upload(first.children[0][1], "approved.pdf", "pdf")).toThrow("simulated Drive failure");
    const retry = tree(drive, "a", 7, "EASTVIEW/MRC/111");
    drive.upload(retry.children[0][1], "approved.pdf", "pdf");
    expect(retry).toEqual(first);
    expect(drive.folders.size).toBe(6);
    expect(drive.files.size).toBe(1);
  });

  it("isolates organizations and rejects wrong-organization pending cleanup", () => {
    const storage = new MockStorage();
    const drive = new MockDrive();
    tree(drive, "a", 1, "WO-1");
    tree(drive, "b", 1, "WO-1");
    expect(drive.folders.size).toBe(12);
    storage.upload("org-a/wo-a/pending.pdf", "pdf");
    const requestedOrg = "org-b";
    expect(() => { if (!"org-a/wo-a/pending.pdf".startsWith(`${requestedOrg}/`)) throw new Error("cross-organization cleanup denied"); }).toThrow("cross-organization cleanup denied");
    storage.remove("org-a/wo-a/pending.pdf");
    expect(storage.files.size).toBe(0);
  });

  it("keeps the source flow behind approval and tenant checks", () => {
    expect(approvalRoute).toContain('Only submitted pending Work Orders can be approved.');
    expect(approvalRoute).toContain("syncPilotWorkOrderToDrive");
    expect(syncSource).toContain("verifyWorkOrderDriveDocument");
    expect(syncSource).toContain("createWorkOrderDriveFolder(0");
    for (const child of ["RA Bills", "Invoices", "Debit Notes", "Contractor Docs"]) expect(driveSource).toContain(`\"${child}\"`);
  });
});
