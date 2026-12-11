"use client";

import { supabase } from "@/lib/supabase";

export async function getAccessToken() {
  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session?.access_token) {
    throw new Error("Your session expired. Please log in again.");
  }

  return session.access_token;
}

export async function apiFetch(path: string, init: RequestInit = {}) {
  const token = await getAccessToken();
  return apiFetchWithToken(path, token, init);
}

export async function apiFetchWithToken(
  path: string,
  token: string,
  init: RequestInit = {},
) {
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${token}`);

  if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30_000);
  if (init.signal) {
    if (init.signal.aborted) controller.abort();
    else init.signal.addEventListener("abort", () => controller.abort(), { once: true });
  }
  let response: Response;
  try {
    // Control-plane catalog and assignment responses must never be served from
    // a stale browser/Next cache after a Platform Owner change.
    response = await fetch(path, { ...init, cache: "no-store", headers, signal: controller.signal });
  } catch (error: any) {
    if (error?.name === "AbortError") throw new Error("Request timed out. Please try again.");
    throw error;
  } finally {
    clearTimeout(timeout);
  }
  const raw = await response.text();
  let result: any = {};
  try { result = raw ? JSON.parse(raw) : {}; } catch { result = { error: response.status === 413 ? "Attachment is too large to upload." : raw || "Request failed." }; }
  if (path.includes("/api/hr/attendance/approval-groups") && path.includes("metadata_only=true")) {
    console.info("[hr_api_fetch]", JSON.stringify({ status: response.status, content_type: response.headers.get("content-type"), raw_length: raw.length, result_keys: Object.keys(result || {}), sites_type: typeof result?.sites, sites_is_array: Array.isArray(result?.sites), sites_keys: result?.sites && typeof result.sites === "object" ? Object.keys(result.sites) : [] }));
  }

  if (!response.ok) {
    const error = new Error(result.error || (response.status === 413 ? "Attachment is too large to upload." : "Request failed."));
    Object.assign(error, result);
    throw error;
  }

  return result;
}

export function formatCurrency(value: number | string | null | undefined) {
  const amount = Number(value || 0);
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatDate(value: string | null | undefined) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date).replaceAll(" ", "-");
}

export function labelize(value: string | null | undefined) {
  const text = String(value || "").trim();
  if (!text) return "-";
  return text
    .split(/[_\s-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(" ");
}
