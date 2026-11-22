import "server-only";

import { Resend } from "resend";

// Email from the app (owner, 22-11-2026: Resend). RESEND_API_KEY and
// EMAIL_FROM (e.g. "AssetNXG <no-reply@assetnxg.app>", a verified domain)
// live only in env files and Vercel. Without them nothing is sent and the
// caller shows the details another way. Never logs what is sent.

export type EmailResult = { ok: true } | { ok: false; reason: "not_configured" | "failed" };

export function emailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
}

export async function sendEmail(message: { to: string; subject: string; html: string; text: string }): Promise<EmailResult> {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!key || !from) return { ok: false, reason: "not_configured" };
  try {
    const { error } = await new Resend(key).emails.send({ from, to: message.to, subject: message.subject, html: message.html, text: message.text });
    if (error) {
      console.error("email not sent", error.name);
      return { ok: false, reason: "failed" };
    }
    return { ok: true };
  } catch (e) {
    console.error("email not sent", e instanceof Error ? e.name : "error");
    return { ok: false, reason: "failed" };
  }
}
