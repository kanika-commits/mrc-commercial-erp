import assert from "node:assert/strict";
import { previewReadOnlyBlocked, previewReadOnlyEnabled } from "../lib/previewReadOnly.ts";

assert.equal(previewReadOnlyEnabled({ SITEQUBE_PREVIEW_READ_ONLY: "true", VERCEL_ENV: "preview" }), true);
assert.equal(previewReadOnlyEnabled({ SITEQUBE_PREVIEW_READ_ONLY: "true", VERCEL_ENV: "production" }), false);
for (const method of ["POST", "PUT", "PATCH", "DELETE"]) assert.equal(previewReadOnlyBlocked(method), true);
for (const method of ["GET", "HEAD", "OPTIONS"]) assert.equal(previewReadOnlyBlocked(method), false);
console.log("PASS: Preview read-only guard blocks mutations and leaves read methods available");
