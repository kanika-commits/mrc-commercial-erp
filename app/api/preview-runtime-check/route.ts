import { NextRequest, NextResponse } from "next/server";

const EXPECTED_REF = "kcuksdrqyfpklgiepwsd";

function tokenRef(token: string | undefined) {
  try {
    if (!token) return { ref: null, role: null };
    const part = token.split(".")[1];
    const payload = JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
    return { ref: payload.ref ?? null, role: payload.role ?? null };
  } catch {
    return { ref: null, role: null };
  }
}

export async function GET(request: NextRequest) {
  if (process.env.VERCEL_ENV !== "preview") {
    return NextResponse.json({ pass: false, reason: "preview_only" }, { status: 404 });
  }
  const expectedToken = process.env.SITEQUBE_RUNTIME_DIAGNOSTIC_TOKEN;
  if (!expectedToken || request.headers.get("x-siteqube-runtime-diagnostic") !== expectedToken) {
    return NextResponse.json({ pass: false, reason: "unauthorized" }, { status: 404 });
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const anon = tokenRef(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  const service = tokenRef(process.env.SUPABASE_SERVICE_ROLE_KEY);
  let connectivity = false;
  try {
    const response = await fetch(`${url}/rest/v1/`, { method: "GET", cache: "no-store" });
    connectivity = response.status < 500;
  } catch {
    connectivity = false;
  }
  const pass = url === `https://${EXPECTED_REF}.supabase.co` && anon.ref === EXPECTED_REF && anon.role === "anon" && service.ref === EXPECTED_REF && service.role === "service_role" && connectivity;
  return NextResponse.json({ pass, project_ref: EXPECTED_REF, url_match: url === `https://${EXPECTED_REF}.supabase.co`, anon_identity: anon.ref === EXPECTED_REF && anon.role === "anon", service_identity: service.ref === EXPECTED_REF && service.role === "service_role", read_only_connectivity: connectivity }, { status: pass ? 200 : 503 });
}
