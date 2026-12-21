import { NextResponse, type NextRequest } from "next/server";
import { previewReadOnlyBlocked, previewReadOnlyEnabled } from "@/lib/previewReadOnly";

export function proxy(request: NextRequest) {
  if (previewReadOnlyEnabled() && previewReadOnlyBlocked(request.method)) {
    return NextResponse.json(
      { error: "Preview is read-only; mutations are disabled." },
      { status: 405, headers: { Allow: "GET, HEAD, OPTIONS", "Cache-Control": "no-store" } },
    );
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/api/:path*", "/admin/:path*", "/work-orders/:path*", "/purchase/:path*", "/forms/:path*", "/hr/:path*", "/labour/:path*"],
};
