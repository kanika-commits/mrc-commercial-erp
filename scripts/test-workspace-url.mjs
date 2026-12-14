import assert from "node:assert/strict";

function workspaceUrl(hostname, localPort = "3000") {
  const local = /^(localhost|127(?:\.\d{1,3}){3}|.+\.localhost)$/i.test(hostname);
  return local ? `http://${hostname}:${localPort}` : `https://${hostname}`;
}

assert.equal(workspaceUrl("testruntimeg.localhost"), "http://testruntimeg.localhost:3000");
assert.equal(workspaceUrl("testruntimeg.localhost", "3100"), "http://testruntimeg.localhost:3100");
assert.equal(workspaceUrl("siteqube-tenant-preview.example.vercel.app"), "https://siteqube-tenant-preview.example.vercel.app");
console.log("Workspace URL checks passed.");
