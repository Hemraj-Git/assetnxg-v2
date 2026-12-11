"use server";

import { refresh, updateTag } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { BRAND_TAG, requirePlatformAdmin } from "@/lib/auth";
import { parseModules } from "@/lib/modules";
import { clientOrigin, isValidOrgSlug } from "@/lib/org-slug";
import { requestHost } from "@/lib/request-host";
import { deliverSignInDetails, noticeAddedToOrg } from "@/lib/sign-in-details";
import { createWithPassword, setTemporaryPassword } from "@/lib/supabase/auth-admin";
import { makeTempPassword, type AccountDetails } from "@/lib/temp-password";

// Super-admin console actions. Each one re-checks the platform admin on the
// server (requirePlatformAdmin) and calls a platform_* database function that
// checks again and writes the audit log. Messages are plain words.

export type ActionState = { error: string | null; success: string | null };

const ok = (success: string): ActionState => ({ error: null, success });
const fail = (error: string): ActionState => ({ error, success: null });

const details = z.object({
  name: z.string().trim().min(1, "Enter the client's name.").max(120, "Keep the name under 120 characters."),
  short_name: z.string().trim().min(1, "Enter a short name.").max(20, "Keep the short name under 20 characters."),
  locale: z.string().regex(/^[a-z]{2}(-[A-Z]{2})?$/, "Choose a language and region."),
  currency: z.string().regex(/^[A-Za-z]{3}$/, "Choose a currency."),
  time_zone: z.string().min(1, "Choose a time zone."),
});

function field(formData: FormData, name: string): string {
  const v = formData.get(name);
  return typeof v === "string" ? v : "";
}

/** The client's portal address, from the address the console is on. */
async function portalOrigin(slug: string): Promise<string> {
  const h = await headers();
  const host = requestHost(h) ?? "";
  const proto = h.get("x-forwarded-proto") === "https" || !/localhost(:\d+)?$/.test(host) ? "https" : "http";
  return clientOrigin(host, slug, proto);
}

/** `account`: the new sign-in details, shown once in a modal. */
export type AdminResult = ActionState & { account?: AccountDetails };

/**
 * Give an email Admin access to a client (owner, 22-11-2026): an existing
 * account gets access at once; a new one is made with a temporary password,
 * emailed and shown once in a modal. Entering someone who hasn't set their own
 * password yet again gives them a new temporary password.
 */
async function inviteOrAddAdmin(orgId: string, slug: string, rawEmail: string): Promise<AdminResult> {
  const email = z.email("Enter a valid email address.").safeParse(rawEmail.trim().toLowerCase());
  if (!email.success) return fail(email.error.issues[0]?.message ?? "Enter a valid email address.");

  const { supabase } = await requirePlatformAdmin();
  const add = () => supabase.rpc("platform_add_member", { p_org: orgId, p_email: email.data, p_roles: ["admin"] });
  const origin = await portalOrigin(slug);
  const { data: orgRows } = await supabase.rpc("platform_organizations", { p_org: orgId });
  const org = orgRows?.[0];
  const orgName = org?.name ?? "your organisation";
  const timeZone = org?.time_zone ?? "Asia/Kolkata";

  const first = await add();
  if (first.error) return fail(first.error.message);
  if (first.data === "added") {
    await noticeAddedToOrg({ email: email.data, personName: null, orgName, origin });
    return ok(`${email.data} is now an Admin. They sign in at ${origin} with their own password.`);
  }

  let userId: string;
  let kind: AccountDetails["kind"] = "created";
  const password = makeTempPassword({ email: email.data });
  if (first.data === "already_member") {
    // Only someone who hasn't set their own password gets a new temporary one
    // (the database refuses the rest); find them through the membership.
    const { data: members } = await supabase.rpc("platform_member_id", { p_org: orgId, p_email: email.data });
    if (!members) return ok(`${email.data} already has access to this client.`);
    userId = members;
    kind = "renewed";
    const check = await supabase.rpc("mark_temp_password", { p_org: orgId, p_user: userId });
    if (check.error) return ok(`${email.data} already has access to this client and has set their own password.`);
    const reset = await setTemporaryPassword(userId, password);
    if (!reset.ok) return fail("A new temporary password couldn't be set. Try again in a moment.");
  } else {
    const created = await createWithPassword(email.data, password);
    if (!created.ok && created.reason === "failed") return fail("The account could not be created. Try again in a moment.");
    const second = await add();
    if (second.error) return fail(second.error.message);
    if (second.data !== "added" && second.data !== "already_member") {
      return fail("The account was made, but it wasn't found afterwards. Try again in a minute.");
    }
    if (!created.ok) return ok(`${email.data} already had an AssetNXG account and is now an Admin.`);
    userId = created.userId;
  }

  const delivered = await deliverSignInDetails({ supabase, orgId, orgName, userId, email: email.data, personName: null, password, origin, timeZone });
  const what = kind === "created" ? "Account created" : "New temporary password";
  return {
    ...ok(delivered.emailed ? `${what} for ${email.data}; sign-in details emailed.` : `${what} for ${email.data}; the email couldn't be sent.`),
    account: {
      kind,
      orgName,
      name: null,
      email: email.data,
      phone: null,
      roles: "Admin",
      department: null,
      tempPassword: password,
      validUntil: delivered.validUntil,
      signInUrl: delivered.signInUrl,
      emailed: delivered.emailed,
    },
  };
}

// ───────────── Create a client ─────────────

/** With `next`: the client was made and its first Admin's details are shown
 *  in a modal before going on to the client's page. */
export type CreateResult = AdminResult & { next?: string };

export async function createOrganization(_prev: CreateResult, formData: FormData): Promise<CreateResult> {
  const { supabase } = await requirePlatformAdmin();

  const parsed = details.safeParse({
    name: field(formData, "name"),
    short_name: field(formData, "short_name"),
    locale: field(formData, "locale"),
    currency: field(formData, "currency"),
    time_zone: field(formData, "time_zone"),
  });
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Check the details.");

  const slug = field(formData, "slug").trim().toLowerCase();
  if (!isValidOrgSlug(slug)) {
    return fail("Use up to 40 lower-case letters, digits and hyphens for the address (not www, admin, console…).");
  }

  const { data: orgId, error } = await supabase.rpc("platform_create_organization", {
    p_name: parsed.data.name,
    p_short_name: parsed.data.short_name,
    p_slug: slug,
    p_locale: parsed.data.locale,
    p_currency: parsed.data.currency.toUpperCase(),
    p_time_zone: parsed.data.time_zone,
    p_modules: parseModules(formData.getAll("modules")),
  });
  if (error || !orgId) return fail(error?.message ?? "The client could not be created.");
  // Its address may have been looked up (and found empty) before it existed.
  updateTag(BRAND_TAG);

  const adminEmail = field(formData, "admin_email").trim();
  let note = "created";
  if (adminEmail) {
    const invited = await inviteOrAddAdmin(orgId, slug, adminEmail);
    if (invited.account) return { ...ok("Client created."), account: invited.account, next: `/console/${orgId}?created-invited` };
    note = invited.error ? "created-invite-failed" : "created-invited";
  }

  redirect(`/console/${orgId}?${note}`);
}

// ───────────── Edit a client ─────────────

export async function updateOrganization(orgId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase } = await requirePlatformAdmin();
  const parsed = details.safeParse({
    name: field(formData, "name"),
    short_name: field(formData, "short_name"),
    locale: field(formData, "locale"),
    currency: field(formData, "currency"),
    time_zone: field(formData, "time_zone"),
  });
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Check the details.");

  const { error } = await supabase.rpc("platform_update_organization", {
    p_org: orgId,
    p_name: parsed.data.name,
    p_short_name: parsed.data.short_name,
    p_locale: parsed.data.locale,
    p_currency: parsed.data.currency.toUpperCase(),
    p_time_zone: parsed.data.time_zone,
  });
  if (error) return fail(error.message);
  updateTag(BRAND_TAG);
  refresh();
  return ok("Details saved.");
}

export async function setModules(orgId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase } = await requirePlatformAdmin();
  const { error } = await supabase.rpc("platform_set_modules", {
    p_org: orgId,
    p_modules: parseModules(formData.getAll("modules")),
  });
  if (error) return fail(error.message);
  refresh();
  return ok("Modules saved. The client's menu updates on their next page load.");
}

export async function setStatus(orgId: string, status: "active" | "suspended"): Promise<ActionState> {
  const { supabase } = await requirePlatformAdmin();
  const { error } = await supabase.rpc("platform_set_status", { p_org: orgId, p_status: status });
  if (error) return fail(error.message);
  updateTag(BRAND_TAG);
  refresh();
  return ok(status === "suspended" ? "Client paused." : "Client resumed.");
}

export async function inviteAdmin(orgId: string, slug: string, _prev: AdminResult, formData: FormData): Promise<AdminResult> {
  const result = await inviteOrAddAdmin(orgId, slug, field(formData, "email"));
  if (!result.error) refresh();
  return result;
}

export async function setSupportAccess(orgId: string, grant: boolean): Promise<ActionState> {
  const { supabase } = await requirePlatformAdmin();
  const { error } = await supabase.rpc(grant ? "platform_grant_support" : "platform_revoke_support", { p_org: orgId });
  if (error) return fail(error.message);
  refresh();
  return ok(grant ? "Support access on. It is recorded in the client's audit log." : "Support access removed.");
}

// ───────────── Logos ─────────────

const LOGO_TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };
const MAX_LOGO_BYTES = 1024 * 1024;

export async function uploadLogo(
  orgId: string,
  kind: "wide" | "mark",
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { supabase } = await requirePlatformAdmin();

  const file = formData.get("logo");
  if (!(file instanceof File) || file.size === 0) return fail("Choose an image file.");
  const ext = LOGO_TYPES[file.type];
  if (!ext) return fail("Use a PNG, JPEG or WebP image.");
  if (file.size > MAX_LOGO_BYTES) return fail("The image is over 1 MB. Use a smaller one.");

  // A new name each time, so browsers and CDNs never show the old logo.
  const path = `${orgId}/${kind}-${crypto.randomUUID()}.${ext}`;
  const upload = await supabase.storage.from("branding").upload(path, file, { contentType: file.type, upsert: false });
  if (upload.error) return fail(`Upload failed: ${upload.error.message}`);

  const { data } = supabase.storage.from("branding").getPublicUrl(path);
  const { error } = await supabase.rpc("platform_set_logo", { p_org: orgId, p_kind: kind, p_url: data.publicUrl });
  if (error) return fail(error.message);

  updateTag(BRAND_TAG);
  refresh();
  return ok(kind === "wide" ? "Logo updated." : "Logo mark updated.");
}

export async function removeLogo(orgId: string, kind: "wide" | "mark"): Promise<ActionState> {
  const { supabase } = await requirePlatformAdmin();
  // p_url null removes the logo (the function's documented behaviour).
  const { error } = await supabase.rpc("platform_set_logo", {
    p_org: orgId,
    p_kind: kind,
    p_url: null as unknown as string,
  });
  if (error) return fail(error.message);
  updateTag(BRAND_TAG);
  refresh();
  return ok("Logo removed. The initials show instead.");
}
