import { Agent } from "undici";

export type AttendanceDiagnosticRoute = "attendance/daily" | "attendance/monthly" | "attendance/approval-groups";
export const supabaseServerDispatcher = new Agent({ maxHeaderSize: 128 * 1024 });

function correlationId() {
  return typeof crypto?.randomUUID === "function" ? crypto.randomUUID() : "diag-" + Date.now() + "-" + Math.random().toString(36).slice(2, 10);
}

function queryName(request: Request) {
  const url = new URL(request.url);
  const keys = [...new Set([...url.searchParams.keys()])].sort();
  return url.pathname + (keys.length ? "?" + keys.join("&") : "");
}

async function resultCount(response: Response) {
  try {
    const payload = await response.clone().json();
    if (Array.isArray(payload)) return payload.length;
    if (payload && typeof payload === "object") {
      const arrays = Object.values(payload).filter(Array.isArray) as unknown[][];
      if (arrays.length === 1) return arrays[0].length;
    }
  } catch {
    // Diagnostics must never affect the authenticated read path.
  }
  return undefined;
}

function details(error: any) {
  return {
    name: error?.name || "Error",
    message: error?.message || String(error),
    cause: {
      code: error?.cause?.code,
      errno: error?.cause?.errno,
      syscall: error?.cause?.syscall,
      hostname: error?.cause?.hostname,
    },
  };
}

function headerReport(headers: Headers | undefined) {
  if (!headers) return { names: [], approx_bytes: 0 };
  const names: string[] = [];
  let approxBytes = 0;
  headers.forEach((value, name) => {
    names.push(name);
    approxBytes += name.length + value.length + 4;
  });
  return { names: names.sort(), approx_bytes: approxBytes };
}

export function routeFromRequest(request: Request): AttendanceDiagnosticRoute | null {
  const path = new URL(request.url).pathname;
  if (path.includes("/api/hr/attendance/daily")) return "attendance/daily";
  if (path.includes("/api/hr/attendance/monthly")) return "attendance/monthly";
  if (path.includes("/api/hr/attendance/approval-groups")) return "attendance/approval-groups";
  return null;
}

export function diagnosticFetch(route: AttendanceDiagnosticRoute, client: "auth" | "admin") {
  return async (input: RequestInfo | URL, init?: RequestInit) => {
    const started = Date.now();
    const request = new Request(input, init);
    const id = correlationId();
    try {
      const response = await fetch(request, { dispatcher: supabaseServerDispatcher } as RequestInit);
      const event = {
        correlation_id: id,
        route,
        query: queryName(request),
        operation: `${client}.supabase.fetch`,
        response_status: response.status,
        elapsed_ms: Date.now() - started,
        result_count: await resultCount(response),
      };
      console.info("attendance_supabase_call " + JSON.stringify(event));
      return response;
    } catch (error) {
      const event = {
        correlation_id: id,
        route,
        query: queryName(request),
        operation: `${client}.supabase.fetch`,
        elapsed_ms: Date.now() - started,
        ...details(error),
      };
      console.error("attendance_supabase_failure " + JSON.stringify(event));
      throw error;
    }
  };
}

export function logFailure(route: AttendanceDiagnosticRoute | null, operation: string, started: number, error: unknown) {
  if (route) console.error("attendance_operation_failure", { route, operation, elapsed_ms: Date.now() - started, ...details(error) });
}
