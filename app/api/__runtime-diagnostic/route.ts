import { NextResponse } from "next/server";
import crypto from "node:crypto";

export const dynamic = "force-dynamic";

function sameSecret(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

function jwtPayload(value: string) {
  try {
    const [, encoded] = value.split(".");
    if (!encoded) return null;
    return JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export async function GET(request: Request) {
  if (process.env.VERCEL_ENV !== "preview") {
    return NextResponse.json({ ok: false }, { status: 404 });
  }
  const expectedToken = process.env.SITEQUBE_RUNTIME_DIAGNOSTIC_TOKEN || "";
  const suppliedToken = request.headers.get("x-siteqube-runtime-diagnostic") || "";
  if (!expectedToken || !sameSecret(suppliedToken, expectedToken)) {
    return NextResponse.json({ ok: false }, { status: 404 });
  }

  const expectedRef = "kcuksdrqyfpklgiepwsd";
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
  const anon = jwtPayload(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "");
  const service = jwtPayload(process.env.SUPABASE_SERVICE_ROLE_KEY || "");
  const urlRef = url.match(/^https:\/\/([a-z0-9]+)\.supabase\.co\/?$/i)?.[1]?.toLowerCase() || null;
  const anonRef = typeof anon?.ref === "string" ? anon.ref.toLowerCase() : null;
  const serviceRef = typeof service?.ref === "string" ? service.ref.toLowerCase() : null;

  let connectivity = false;
  try {
    const response = await fetch(`${url.replace(/\/$/, "")}/rest/v1/`, {
      headers: {
        apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "",
        Authorization: `Bearer ${process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ""}`,
      },
      cache: "no-store",
    });
    connectivity = response.status >= 200 && response.status < 500;
  } catch {
    connectivity = false;
  }

  return NextResponse.json({
    ok: urlRef === expectedRef && anonRef === expectedRef && serviceRef === expectedRef && anon?.role === "anon" && service?.role === "service_role" && connectivity,
    project_ref: urlRef,
    anon_project_match: anonRef === expectedRef,
    anon_role: anon?.role === "anon",
    service_project_match: serviceRef === expectedRef,
    service_role: service?.role === "service_role",
    read_only_connectivity: connectivity,
  }, { headers: { "cache-control": "no-store" } });
}
