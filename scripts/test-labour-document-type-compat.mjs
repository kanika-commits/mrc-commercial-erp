import assert from "node:assert/strict";
import fs from "node:fs";

const constants = fs.readFileSync("lib/labour/constants.ts", "utf8");
const migration = fs.readFileSync("supabase/migrations/202612290002_labour_document_type_compat.sql", "utf8");

const expected = [
  "Aadhaar", "Aadhaar Card", "Aadhaar Front", "Aadhaar Back", "PAN",
  "Voter ID", "Driving Licence", "Bank Passbook", "ESIC Card", "PF / UAN",
  "Bank Proof", "Photo", "UAN Card", "ESI Card", "Police Verification",
  "Medical Certificate", "Skill Certificate", "Experience Certificate", "Other",
];

for (const value of expected) {
  assert.match(constants, new RegExp(`\\"${value.replace(/[.*+?^${}()|[\\]\\\\]/g, "\\\\$&")}\\"`), `${value} must remain selectable`);
  assert.match(migration, new RegExp(`'${value.replace(/[.*+?^${}()|[\\]\\\\]/g, "\\\\$&")}'`), `${value} must be accepted by the database constraint`);
}

assert.match(migration, /drop constraint if exists labour_documents_type_check/);
assert.match(migration, /add constraint labour_documents_type_check/);
assert.match(migration, /not valid/);
console.log(`PASS: ${expected.length} Labour document types align with the compatibility constraint`);
