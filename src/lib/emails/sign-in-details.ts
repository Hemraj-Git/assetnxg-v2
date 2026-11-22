// The email a new person gets with their sign-in details (owner,
// 22-11-2026): the client's name, where to sign in, their email and
// temporary password, until when it works, and that they choose their own
// password at the first sign-in. Plain HTML (every value escaped) and text.

export type SignInDetails = {
  orgName: string;
  personName: string | null;
  email: string;
  tempPassword: string;
  /** e.g. https://soms.assetnxg.app/sign-in */
  signInUrl: string;
  /** DD-MM-YYYY, the last day it works. */
  validUntil: string;
};

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);
}

export function signInDetailsEmail(d: SignInDetails): { subject: string; html: string; text: string } {
  const hello = d.personName ? `Hello ${d.personName},` : "Hello,";
  const subject = `Your ${d.orgName} account on AssetNXG`;
  const text = [
    hello,
    "",
    `An account has been made for you on AssetNXG for ${d.orgName}.`,
    "",
    `Sign in at: ${d.signInUrl}`,
    `Email: ${d.email}`,
    `Temporary password: ${d.tempPassword}`,
    "",
    `The temporary password works until ${d.validUntil}. When you first sign in you will choose your own password.`,
    "",
    "If you weren't expecting this, you can ignore this email.",
  ].join("\n");

  const e = escapeHtml;
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#F1F5F9;font-family:Arial,Helvetica,sans-serif;color:#0F172A">
<table role="presentation" width="100%" style="max-width:520px;margin:0 auto;background:#FFFFFF;border:1px solid #E2E8F0;border-radius:10px">
<tr><td style="padding:24px">
<p style="margin:0 0 12px;font-size:15px">${e(hello)}</p>
<p style="margin:0 0 16px;font-size:15px">An account has been made for you on AssetNXG for <strong>${e(d.orgName)}</strong>.</p>
<table role="presentation" style="margin:0 0 16px;font-size:15px;border-collapse:collapse">
<tr><td style="padding:4px 16px 4px 0;color:#475569">Email</td><td style="padding:4px 0"><strong>${e(d.email)}</strong></td></tr>
<tr><td style="padding:4px 16px 4px 0;color:#475569">Temporary password</td><td style="padding:4px 0;font-family:Consolas,Menlo,monospace;font-size:16px"><strong>${e(d.tempPassword)}</strong></td></tr>
</table>
<p style="margin:0 0 20px"><a href="${e(d.signInUrl)}" style="display:inline-block;background:#1D4ED8;color:#FFFFFF;text-decoration:none;padding:10px 18px;border-radius:6px;font-size:15px">Sign in</a></p>
<p style="margin:0 0 8px;font-size:14px;color:#475569">The temporary password works until ${e(d.validUntil)}. When you first sign in you will choose your own password.</p>
<p style="margin:0;font-size:13px;color:#64748B">If you weren't expecting this, you can ignore this email.</p>
</td></tr></table></body></html>`;
  return { subject, html, text };
}

/** For someone who already has an AssetNXG account and was added to another client. */
export function addedToOrgEmail(d: { orgName: string; personName: string | null; signInUrl: string }): { subject: string; html: string; text: string } {
  const hello = d.personName ? `Hello ${d.personName},` : "Hello,";
  const subject = `You now have access to ${d.orgName} on AssetNXG`;
  const text = `${hello}\n\nYou have been added to ${d.orgName} on AssetNXG. Sign in with your usual password at: ${d.signInUrl}`;
  const e = escapeHtml;
  const html = `<!doctype html><html><body style="font-family:Arial,Helvetica,sans-serif;color:#0F172A;font-size:15px">
<p>${e(hello)}</p><p>You have been added to <strong>${e(d.orgName)}</strong> on AssetNXG. Sign in with your usual password.</p>
<p><a href="${e(d.signInUrl)}">${e(d.signInUrl)}</a></p></body></html>`;
  return { subject, html, text };
}
