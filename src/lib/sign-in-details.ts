import "server-only";

import { formatDate } from "@/lib/dates";
import { emailConfigured, sendEmail } from "@/lib/email";
import { addedToOrgEmail, signInDetailsEmail } from "@/lib/emails/sign-in-details";
import type { createClient } from "@/lib/supabase/server";
import { TEMP_PASSWORD_DAYS } from "@/lib/temp-password";

// After an account gets a temporary password (owner, 22-11-2026): mark it
// in the database with the Admin's own session (the database checks who may),
// then email the details. The details always come back so the Admin sees
// them once, in a modal; if the email failed they share them privately.

type Supabase = Awaited<ReturnType<typeof createClient>>;

export type Delivery = { emailed: boolean; validUntil: string; signInUrl: string };

export async function deliverSignInDetails(input: {
  supabase: Supabase;
  orgId: string;
  orgName: string;
  userId: string;
  email: string;
  personName: string | null;
  password: string;
  /** The client's address, e.g. https://soms.assetnxg.app */
  origin: string;
  timeZone: string;
}): Promise<Delivery> {
  const marked = await input.supabase.rpc("mark_temp_password", { p_org: input.orgId, p_user: input.userId });
  if (marked.error) console.error("temporary password not marked", marked.error.code);
  const signInUrl = `${input.origin}/sign-in`;
  const validUntil = formatDate(new Date(Date.now() + TEMP_PASSWORD_DAYS * 86_400_000).toISOString(), input.timeZone);
  const sent = await sendEmail({
    to: input.email,
    ...signInDetailsEmail({
      orgName: input.orgName,
      personName: input.personName,
      email: input.email,
      tempPassword: input.password,
      signInUrl,
      validUntil,
    }),
  });
  return { emailed: sent.ok, validUntil, signInUrl };
}

/** Someone with an AssetNXG account added to another client: a short notice
 *  when email is set up (best effort). */
export async function noticeAddedToOrg(input: { email: string; personName: string | null; orgName: string; origin: string }): Promise<void> {
  if (!emailConfigured()) return;
  await sendEmail({ to: input.email, ...addedToOrgEmail({ orgName: input.orgName, personName: input.personName, signInUrl: `${input.origin}/sign-in` }) });
}
