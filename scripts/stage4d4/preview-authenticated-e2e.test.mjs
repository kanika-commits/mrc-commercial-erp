import { describe, expect, it } from "vitest";

describe("Preview authenticated E2E diagnostics", () => {
  it("formats structured API errors without object coercion or secrets", async () => {
    const { responseError } = await import("../preview-e2e-diagnostics.mjs");
    const message = responseError({
      response: { status: 409 },
      body: { error: { code: "23505", message: "Employee is already linked.", details: "duplicate mapping", hint: "reload" } },
    });
    expect(message).toBe("HTTP 409; code=23505; message=Employee is already linked.; details=duplicate mapping; hint=reload");
    expect(message).not.toContain("[object Object]");
  });
});
