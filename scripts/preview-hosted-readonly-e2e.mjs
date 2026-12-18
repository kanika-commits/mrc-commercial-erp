#!/usr/bin/env node
import { createClient } from "@supabase/supabase-js";
import { PDFDocument } from "pdf-lib";
import fs from "node:fs";

if (fs.existsSync(".env.local")) for (const line of fs.readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (match && !process.env[match[1]]) process.env[match[1]] = match[2].replace(/^['\"]|['\"]$/g, "");
}
const required = ["E2E_PREVIEW_BASE_URL", "NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "VERCEL_AUTOMATION_BYPASS_SECRET", "E2E_PREVIEW_ORG_A_EMAIL", "E2E_PREVIEW_ORG_A_PASSWORD", "E2E_PREVIEW_ORG_B_EMAIL", "E2E_PREVIEW_ORG_B_PASSWORD"];
const missing = required.filter((name) => !process.env[name]);
if (missing.length) { console.error(`NOT RUN: missing protected variables: ${missing.join(", ")}`); process.exit(2); }
if (!/kcuksdrqyfpklgiepwsd/i.test(process.env.NEXT_PUBLIC_SUPABASE_URL)) throw new Error("Refusing non-Preview Supabase project.");
const base = process.env.E2E_PREVIEW_BASE_URL.replace(/\/$/, "");
const ids = {
  workOrder: process.env.E2E_MRC_WORK_ORDER_ID || "b9030005-9c48-4ac6-b9f1-dedd0f07c590",
  purchaseOrder: process.env.E2E_MRC_PURCHASE_ORDER_ID || "2635baa5-e0d8-4ac5-adf0-6e9a781fbbaa",
};
const client = () => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
async function login(email, password) { const result = await client().auth.signInWithPassword({ email, password }); if (result.error || !result.data.session) throw new Error("Preview authentication failed."); return result.data.session.access_token; }
async function request(token, path) { const response = await fetch(`${base}${path}`, { headers: { Authorization: `Bearer ${token}`, "x-vercel-protection-bypass": process.env.VERCEL_AUTOMATION_BYPASS_SECRET } }); const bytes = new Uint8Array(await response.arrayBuffer()); return { response, bytes }; }
function sanitizedJson(bytes, type) {
  if (!type.includes("application/json")) return null;
  try {
    const payload = JSON.parse(new TextDecoder().decode(bytes));
    const allowed = ["code", "message", "details", "hint", "error"];
    return Object.fromEntries(allowed.filter((key) => payload?.[key] !== undefined).map((key) => [key, String(payload[key]).slice(0, 500)]));
  } catch { return null; }
}
async function pdfCheck(label, token, path) {
  const result = await request(token, path);
  const type = result.response.headers.get("content-type") || "";
  if (!result.response.ok || !type.includes("application/pdf") || result.bytes.length < 100 || String.fromCharCode(...result.bytes.slice(0, 4)) !== "%PDF") {
    const diagnostic = sanitizedJson(result.bytes, type);
    throw new Error(`${label}: expected PDF, got HTTP ${result.response.status} ${type}${diagnostic ? `; sanitized_error=${JSON.stringify(diagnostic)}` : ""}`);
  }
  const pdf = await PDFDocument.load(result.bytes);
  console.log(`PASS: ${label} HTTP ${result.response.status}, pages=${pdf.getPageCount()}, bytes=${result.bytes.length}`);
}
async function denied(label, token, path) { const result = await request(token, path); if (![403, 404].includes(result.response.status)) throw new Error(`${label}: expected 403/404, got HTTP ${result.response.status}`); console.log(`PASS: ${label} HTTP ${result.response.status}`); }
const tokenA = await login(process.env.E2E_PREVIEW_ORG_A_EMAIL, process.env.E2E_PREVIEW_ORG_A_PASSWORD);
const tokenB = await login(process.env.E2E_PREVIEW_ORG_B_EMAIL, process.env.E2E_PREVIEW_ORG_B_PASSWORD);
const checks = [
  ["MRC Work Order PDF", () => pdfCheck("MRC Work Order PDF", tokenA, `/api/work-orders/${ids.workOrder}/generated-pdf`)],
  ["MRC Purchase Order PDF", () => pdfCheck("MRC Purchase Order PDF", tokenA, `/api/procurement/purchase-orders/${ids.purchaseOrder}/pdf`)],
  ["Runtime G Work Order denial", () => denied("Runtime G Work Order denial", tokenB, `/api/work-orders/${ids.workOrder}/generated-pdf`)],
  ["Runtime G Purchase Order denial", () => denied("Runtime G Purchase Order denial", tokenB, `/api/procurement/purchase-orders/${ids.purchaseOrder}/pdf`)],
];
let failures = 0;
for (const [label, check] of checks) { try { await check(); } catch (error) { failures += 1; console.error(`FAIL: ${label}: ${error instanceof Error ? error.message : "sanitized check failure"}`); } }
if (failures) process.exitCode = 1;
else console.log("PASS: hosted read-only Preview PDF and tenant-boundary checks");
