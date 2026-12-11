import { describe, expect, it, vi } from "vitest";

describe("authenticated lookup diagnostics", () => {
  it("logs only route/query metadata, status, duration, count, and correlation id", async () => {
    const logs = [];
    const originalInfo = console.info;
    console.info = (...args) => logs.push(args);
    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async () => new Response(JSON.stringify([{ id: "redacted" }]), { status: 200 }));
    try {
      const { diagnosticFetch } = await import("../../lib/serverSupabaseDiagnostics.ts");
      const response = await diagnosticFetch("attendance/daily", "admin")("https://db.test/rest/v1/hr_employees?organization_id=secret", { method: "GET" });
      expect(response.status).toBe(200);
      const line = logs.find(([message]) => message.startsWith("attendance_supabase_call "))[0];
      const event = JSON.parse(line.slice("attendance_supabase_call ".length));
      expect(event).toMatchObject({ route: "attendance/daily", query: "/rest/v1/hr_employees?organization_id", response_status: 200, result_count: 1 });
      expect(event.correlation_id).toEqual(expect.any(String));
      expect(JSON.stringify(event)).not.toContain("secret");
      expect(JSON.stringify(event)).not.toContain("redacted");
      expect(event).not.toHaveProperty("request_headers");
      expect(event).not.toHaveProperty("response_headers");
    } finally {
      console.info = originalInfo;
      globalThis.fetch = originalFetch;
    }
  });
});
