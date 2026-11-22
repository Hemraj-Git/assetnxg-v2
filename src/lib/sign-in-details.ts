import "server-only";

import { formatDate } from "@/lib/dates";
import { emailConfigured, sendEmail } from "@/lib/email";
import { addedToOrgEmail, signInDetailsEmail } from "@/lib/emails/sign-in-details";
import type { createClient } from "@/lib/supabase/server";
import { TEMP_PASSWORD_DAYS } from "@/lib/temp-password";

// After an account gets a temporary password (owner, 22-11-2026): mark it
// in the database with the Admin's own session (the database checks who may),
// then email the details. If email isn't set up or fails, the password comes
// back so the Admin can share it once, privately.

type Supabase = Awaited<ReturnType<typeof createClient>>;

export type Delivery = { emailed: true } | { emailed: false; tempPassword: string; marked: boolean };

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
  const validUntil = formatDate(new Date(Date.now() + TEMP_PASSWORD_DAYS * 86_400_000).toISOString(), input.timeZone);
  const sent = await sendEmail({
    to: input.email,
    ...signInDetailsEmail({
      orgName: input.orgName,
      personName: input.personName,
      email: input.email,
      tempPassword: input.password,
      signInUrl: `${input.origin}/sign-in`,
      validUntil,
    }),
  });
  if (sent.ok && !marked.error) return { emailed: true };
  return { emailed: false, tempPassword: input.password, marked: !marked.error };
}

/** Someone with an AssetNXG account added to another client: a short notice
 *  when email is set up (best effort). */
export async function noticeAddedToOrg(input: { email: string; personName: string | null; orgName: string; origin: string }): Promise<void> {
  if (!emailConfigured()) return;
  await sendEmail({ to: input.email, ...addedToOrgEmail({ orgName: input.orgName, personName: input.personName, signInUrl: `${input.origin}/sign-in` }) });
}
