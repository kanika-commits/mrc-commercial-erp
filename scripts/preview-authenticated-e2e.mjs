#!/usr/bin/env node
import { createClient } from "@supabase/supabase-js";
import fs from "node:fs";
import { responseError } from "./preview-e2e-diagnostics.mjs";

// Load protected local configuration without ever printing values. Shell/CI
// variables remain authoritative when already present.
if (fs.existsSync(".env.local")) {
  for (const line of fs.readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (match && !process.env[match[1]]) process.env[match[1]] = match[2].replace(/^['\"]|['\"]$/g, "");
  }
}

const names = [
  "E2E_PREVIEW_BASE_URL", "NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "E2E_PREVIEW_ORG_A_EMAIL", "E2E_PREVIEW_ORG_A_PASSWORD",
  "E2E_PREVIEW_ORG_B_EMAIL", "E2E_PREVIEW_ORG_B_PASSWORD",
  "VERCEL_AUTOMATION_BYPASS_SECRET",
];
const missing = names.filter((name) => !process.env[name]);
if (missing.length) {
  console.error(`NOT RUN: missing protected variables: ${missing.join(", ")}`);
  process.exit(2);
}
if (!/kcuksdrqyfpklgiepwsd/i.test(process.env.NEXT_PUBLIC_SUPABASE_URL)) {
  console.error("REFUSED: NEXT_PUBLIC_SUPABASE_URL is not the approved Preview project.");
  process.exit(3);
}
const base = process.env.E2E_PREVIEW_BASE_URL.replace(/\/$/, "");
function authClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
const runId = `preview-e2e-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const results = [];

async function login(email, password) {
  const { data, error } = await authClient().auth.signInWithPassword({ email, password });
  if (error || !data.session) throw new Error("Preview authentication failed.");
  return data.session.access_token;
}
async function api(token, path, init = {}) {
  const response = await fetch(`${base}${path}`, {
    ...init,
    headers: {
      authorization: token ? `Bearer ${token}` : "",
      "x-vercel-protection-bypass": process.env.VERCEL_AUTOMATION_BYPASS_SECRET,
      ...(init.headers || {}),
    },
  });
  const contentType = response.headers.get("content-type") || "";
  const body = contentType.includes("application/json") ? await response.json() : await response.arrayBuffer();
  return { response, body };
}
function record(name, state, evidence) { results.push({ name, state, evidence }); console.log(`${state}: ${name}${evidence ? ` (${evidence})` : ""}`); }
async function check(name, fn) { try { await fn(); } catch (error) { record(name, "FAIL", error instanceof Error ? error.message : "request failed"); } }
function required(name) { const value = process.env[name]; if (!value) throw new Error(`missing ${name}`); return value; }
function json(name) { return JSON.parse(required(name)); }
function fixtureJson(name) {
  const raw = process.env[name];
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { throw new Error(`${name} is not valid JSON`); }
}

const tokenA = await login(process.env.E2E_PREVIEW_ORG_A_EMAIL, process.env.E2E_PREVIEW_ORG_A_PASSWORD);
const tokenB = await login(process.env.E2E_PREVIEW_ORG_B_EMAIL, process.env.E2E_PREVIEW_ORG_B_PASSWORD);
await check("cross-tenant employee API rejection", async () => {
  const employeeId = required("E2E_ORG_B_EMPLOYEE_ID");
  const { response, body } = await api(tokenA, `/api/hr/employees/users?employee_id=${encodeURIComponent(employeeId)}`);
  const users = Array.isArray(body?.users) ? body.users : null;
  if (response.ok && users?.length) throw new Error(`foreign employee leaked ${users.length} user record(s)`);
  if (![200, 403, 404].includes(response.status)) throw new Error(`unexpected HTTP ${response.status}`);
  record("cross-tenant employee API rejection", "PASS", `HTTP ${response.status}; no foreign users returned`);
});
await check("unauthenticated employee-link request rejection", async () => {
  const result = await api("", `/api/admin/users/${encodeURIComponent(required("E2E_ORG_A_TARGET_USER_ID"))}`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ linked_employee_id: required("E2E_ORG_A_EMPLOYEE_ID") }) });
  if (![401, 403].includes(result.response.status)) throw new Error(`expected 401/403, got ${result.response.status}`);
  record("unauthenticated employee-link request rejection", "PASS", `HTTP ${result.response.status}`);
});
await check("employee link/unlink persistence", async () => {
  const userId = required("E2E_ORG_A_TARGET_USER_ID");
  const employeeId = required("E2E_ORG_A_EMPLOYEE_ID");
  const linked = await api(tokenA, `/api/admin/users/${encodeURIComponent(userId)}`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ linked_employee_id: employeeId }) });
  if (!linked.response.ok) throw new Error(`link ${responseError(linked)}`);
  const refreshed = await api(tokenA, `/api/admin/users/${encodeURIComponent(userId)}`);
  if (!refreshed.response.ok || refreshed.body?.linkedEmployee?.id !== employeeId) throw new Error("link did not persist after refresh");
  const unlinked = await api(tokenA, `/api/admin/users/${encodeURIComponent(userId)}`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ linked_employee_id: null }) });
  if (!unlinked.response.ok) throw new Error(`unlink ${responseError(unlinked)}`);
  const afterUnlink = await api(tokenA, `/api/admin/users/${encodeURIComponent(userId)}`);
  if (!afterUnlink.response.ok || afterUnlink.body?.linkedEmployee) throw new Error("unlink did not persist after refresh");
  record("employee link/unlink persistence", "PASS", "link and unlink persisted across refresh");
});

const optional = [
  ["labour wages/submission/approval", "E2E_LABOUR_CASE_JSON"],
  ["Work Order PDF download", "E2E_WORK_ORDER_CASE_JSON"],
  ["PO approval/snapshots/PDF", "E2E_PO_CASE_JSON"],
  ["cross-tenant record/document denial", "E2E_CROSS_TENANT_CASE_JSON"],
];
for (const [name, env] of optional) {
  if (name === "Work Order PDF download") {
    const fixture = fixtureJson(env);
    if (!fixture?.ownWorkOrderId || !fixture?.foreignWorkOrderId) {
      record(name, "NOT RUN", `configure ${env} with ownWorkOrderId and foreignWorkOrderId`);
      continue;
    }
    await check(name, async () => {
      const own = await api(tokenA, `/api/work-orders/${encodeURIComponent(fixture.ownWorkOrderId)}/generated-pdf`);
      const type = own.response.headers.get("content-type") || "";
      if (!own.response.ok || !type.includes("application/pdf") || own.bytes.length < 100 || String.fromCharCode(...own.bytes.slice(0, 4)) !== "%PDF") {
        throw new Error(`own-tenant PDF expected 200 application/pdf, got HTTP ${own.response.status} ${type}`);
      }
      const pdf = await PDFDocument.load(own.bytes);
      if (pdf.getPageCount() < 1) throw new Error("own-tenant PDF has no pages");
      for (const [label, token, id] of [["A→B PDF denial", tokenA, fixture.foreignWorkOrderId], ["B→A PDF denial", tokenB, fixture.ownWorkOrderId]]) {
        const deniedPdf = await api(token, `/api/work-orders/${encodeURIComponent(id)}/generated-pdf`);
        if (![403, 404].includes(deniedPdf.response.status)) throw new Error(`${label}: expected 403/404, got HTTP ${deniedPdf.response.status}`);
        const deniedApi = await api(token, `/api/work-orders/${encodeURIComponent(id)}`);
        if (![403, 404].includes(deniedApi.response.status)) throw new Error(`${label} API: expected 403/404, got HTTP ${deniedApi.response.status}`);
      }
      record(name, "PASS", `own PDF HTTP ${own.response.status}, pages=${pdf.getPageCount()}; both tenant directions denied for API/PDF`);
    });
  } else if (!process.env[env]) {
    record(name, "NOT RUN", `configure ${env} with a reviewed Preview fixture plan`);
  } else {
    record(name, "NOT RUN", "fixture-specific runner integration is not part of this harness");
  }
}
console.log(`run_id=${runId}`);
if (results.some((result) => result.state === "FAIL")) process.exitCode = 1;
