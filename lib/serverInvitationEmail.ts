export type DriveInvitationEmail = { to: string; organizationName: string; invitationUrl: string; expiresAt: string };

import * as nodemailer from "nodemailer";

function required(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`SMTP configuration is incomplete: ${name} is required.`);
  return value;
}

function smtpPort() {
  const value = Number(process.env.SMTP_PORT || "587");
  if (!Number.isInteger(value) || value < 1 || value > 65535) throw new Error("SMTP configuration is invalid: SMTP_PORT must be a valid port.");
  return value;
}

function smtpSecure(port: number) {
  const raw = process.env.SMTP_SECURE?.trim().toLowerCase();
  if (raw && raw !== "true" && raw !== "false") throw new Error("SMTP configuration is invalid: SMTP_SECURE must be true or false.");
  return raw ? raw === "true" : port === 465;
}

function createTransport() {
  const port = smtpPort();
  return nodemailer.createTransport({
    host: required("SMTP_HOST"),
    port,
    secure: smtpSecure(port),
    auth: { user: required("SMTP_USER"), pass: required("SMTP_PASSWORD") },
  });
}

export async function sendDriveConnectionInvitation(email: DriveInvitationEmail) {
  const from = required("SMTP_FROM");
  if (!/^\S+@\S+\.\S+$/.test(email.to)) throw new Error("The invitation recipient email is invalid.");
  if (!email.organizationName || !email.invitationUrl || !email.expiresAt) throw new Error("The invitation email is missing required details.");
  const transport = createTransport();

  try {
    await transport.sendMail({
      from,
      to: email.to,
      replyTo: process.env.SMTP_REPLY_TO?.trim() || undefined,
      subject: `Google Drive connection invitation for ${email.organizationName}`,
      text: [
        `You have been invited to connect Google Drive for ${email.organizationName}.`,
        "",
        `Open this invitation link: ${email.invitationUrl}`,
        "",
        `This invitation expires on ${new Date(email.expiresAt).toISOString()}.`,
      ].join("\n"),
    });
  } catch {
    throw new Error("The Drive invitation email could not be delivered.");
  }
}
