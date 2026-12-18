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
const poId = process.env.E2E_MRC_PURCHASE_ORDER_ID || "2635baa5-e0d8-4ac5-adf0-6e9a781fbbaa";
const client = () => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
async function login(email, password) { const result = await client().auth.signInWithPassword({ email, password }); if (result.error || !result.data.session) throw new Error("Preview authentication failed."); return result.data.session.access_token; }
async function request(token) { const response = await fetch(`${base}/api/procurement/purchase-orders/${poId}/pdf`, { headers: { Authorization: `Bearer ${token}`, "x-vercel-protection-bypass": process.env.VERCEL_AUTOMATION_BYPASS_SECRET } }); return { response, bytes: new Uint8Array(await response.arrayBuffer()) }; }
function errorPayload(bytes, type) { if (!type.includes("application/json")) return null; try { const p = JSON.parse(new TextDecoder().decode(bytes)); return Object.fromEntries(["code", "message", "details", "hint", "error"].filter((k) => p?.[k] !== undefined).map((k) => [k, String(p[k]).slice(0, 500)])); } catch { return null; } }
const tokenA = await login(process.env.E2E_PREVIEW_ORG_A_EMAIL, process.env.E2E_PREVIEW_ORG_A_PASSWORD);
const tokenB = await login(process.env.E2E_PREVIEW_ORG_B_EMAIL, process.env.E2E_PREVIEW_ORG_B_PASSWORD);
const own = await request(tokenA);
const ownType = own.response.headers.get("content-type") || "";
if (!own.response.ok || !ownType.includes("application/pdf") || String.fromCharCode(...own.bytes.slice(0, 4)) !== "%PDF") throw new Error(`FAIL: MRC PO PDF HTTP ${own.response.status} ${ownType}${errorPayload(own.bytes, ownType) ? `; sanitized_error=${JSON.stringify(errorPayload(own.bytes, ownType))}` : ""}`);
const pdf = await PDFDocument.load(own.bytes);
console.log(`PASS: MRC PO PDF HTTP ${own.response.status}, pages=${pdf.getPageCount()}, bytes=${own.bytes.length}`);
const foreign = await request(tokenB);
if (![403, 404].includes(foreign.response.status)) throw new Error(`FAIL: cross-tenant PO denial expected 403/404, got HTTP ${foreign.response.status}`);
console.log(`PASS: cross-tenant PO denial HTTP ${foreign.response.status}`);
