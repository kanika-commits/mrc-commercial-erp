import { beforeEach, describe, expect, it, vi } from "vitest";

const sendMail = vi.fn(async () => ({ messageId: "test-message" }));
vi.mock("nodemailer", () => ({ createTransport: vi.fn(() => ({ sendMail })) }));

const originalEnv = { ...process.env };
const email = await import("../../lib/serverInvitationEmail.ts");

beforeEach(() => {
  for (const key of Object.keys(process.env)) if (!(key in originalEnv)) delete process.env[key];
  Object.assign(process.env, originalEnv, {
    SMTP_HOST: "smtp.example.test",
    SMTP_PORT: "587",
    SMTP_SECURE: "false",
    SMTP_USER: "clone-user",
    SMTP_PASSWORD: "clone-password",
    SMTP_FROM: "SiteQube <no-reply@example.test>",
  });
  sendMail.mockClear();
});

describe("server invitation SMTP delivery", () => {
  it("sends the invitation URL through the configured SMTP transport", async () => {
    await email.sendDriveConnectionInvitation({
      to: "owner@example.test",
      organizationName: "Clone Organization",
      invitationUrl: "http://localhost:3000/drive-connect/test-token",
      expiresAt: "2026-12-09T12:00:00.000Z",
    });
    expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({
      from: "SiteQube <no-reply@example.test>",
      to: "owner@example.test",
      subject: "Google Drive connection invitation for Clone Organization",
      text: expect.stringContaining("http://localhost:3000/drive-connect/test-token"),
    }));
  });

  it("fails clearly when required SMTP configuration is missing", async () => {
    delete process.env.SMTP_PASSWORD;
    await expect(email.sendDriveConnectionInvitation({
      to: "owner@example.test", organizationName: "Clone Organization", invitationUrl: "https://example.test/invite", expiresAt: "2026-12-09T12:00:00.000Z",
    })).rejects.toThrow("SMTP_PASSWORD is required");
    expect(sendMail).not.toHaveBeenCalled();
  });

  it("does not expose transport errors", async () => {
    sendMail.mockRejectedValueOnce(new Error("secret host response"));
    await expect(email.sendDriveConnectionInvitation({
      to: "owner@example.test", organizationName: "Clone Organization", invitationUrl: "https://example.test/invite-token", expiresAt: "2026-12-09T12:00:00.000Z",
    })).rejects.toThrow("The Drive invitation email could not be delivered.");
    await expect(email.sendDriveConnectionInvitation({
      to: "owner@example.test", organizationName: "Clone Organization", invitationUrl: "https://example.test/invite-token", expiresAt: "2026-12-09T12:00:00.000Z",
    })).resolves.toBeUndefined();
  });
});
