"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { requireAdmin, type AppRole } from "@/lib/auth";
import { daysBetween, parseDisplayDate, todayIso } from "@/lib/dates";
import { plainDbError } from "@/lib/db-errors";
import { TRY_AGAIN, fail, ok, optionalId, text, type ActionState } from "@/lib/form-actions";
import { parseAssignableRoles, roleGroupsFor, roleSummary } from "@/lib/roles";
import { requestOrigin } from "@/lib/request-origin";
import { deliverSignInDetails, noticeAddedToOrg } from "@/lib/sign-in-details";
import { createWithPassword, setTemporaryPassword } from "@/lib/supabase/auth-admin";
import { makeTempPassword, type AccountDetails } from "@/lib/temp-password";
import { cleanDesignationName, designationNameProblem, mergeRoles, parseDesignationChoice, type DesignationChoice } from "./people-table";

// People & departments (Admins only). Each action re-checks the Admin on the
// server (requireAdmin); the database checks again (RLS, org_add_member,
// the keep-an-Admin and no-loop triggers) and logs every change.

export type { ActionState };

// ───────────── People ─────────────

const inviteSchema = z.object({
  email: z.email("Enter a valid email address.").transform((e) => e.toLowerCase()),
  full_name: z.string().min(1, "Enter the person's name.").max(120, "Keep the name under 120 characters."),
  phone: z
    .string()
    .max(20, "Keep the phone number under 20 characters.")
    .regex(/^[+\d\s()-]*$/, "Use digits, spaces and + ( ) - only."),
});

/** `account`: the new sign-in details, shown once in a modal. */
export type PersonResult = ActionState & { account?: AccountDetails };

/**
 * Add a person (owner, 22-11-2026): an existing AssetNXG account joins
 * straight away; otherwise the account is made with a temporary password,
 * the sign-in details are emailed and shown once to the Admin in a modal,
 * and they choose their own password at the first sign-in.
 */
export async function invitePerson(_prev: PersonResult, formData: FormData): Promise<PersonResult> {
  const { ctx, supabase } = await requireAdmin();

  const parsed = inviteSchema.safeParse({
    email: text(formData, "email"),
    full_name: text(formData, "full_name"),
    phone: text(formData, "phone"),
  });
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Check the details.");

  const roles = parseAssignableRoles(formData.getAll("roles"), ctx.modules);
  if (roles.length === 0) return fail("Choose at least one role.");
  const department = optionalId(formData, "department_id");
  if (department === undefined) return fail("Choose a department from the list.");
  const title = parseDesignationChoice(text(formData, "designation_id"), text(formData, "new_designation"));
  if ("error" in title) return fail(title.error);

  const add = () =>
    supabase.rpc("org_add_member", {
      p_org: ctx.brand.id,
      p_email: parsed.data.email,
      p_roles: roles,
      p_department: department ?? undefined,
    });

  const origin = await requestOrigin();
  const first = await add();
  if (first.error) return fail(plainDbError(first.error, TRY_AGAIN));
  if (first.data === "added") {
    const titled = await setDesignationByEmail(supabase, ctx.brand.id, parsed.data.email, title.choice);
    await noticeAddedToOrg({ email: parsed.data.email, personName: parsed.data.full_name, orgName: ctx.brand.name, origin });
    refresh();
    return ok(`${parsed.data.email} already had an AssetNXG account and can sign in now with their own password.${titled}`);
  }
  if (first.data === "already_member") return fail(`${parsed.data.email} is already in ${ctx.brand.name}.`);

  const password = makeTempPassword({ email: parsed.data.email, name: parsed.data.full_name });
  const created = await createWithPassword(parsed.data.email, password, {
    full_name: parsed.data.full_name,
    phone: parsed.data.phone || undefined,
  });
  if (!created.ok && created.reason === "failed") {
    console.error("account not created", created.message);
    return fail("The account could not be created. Try again in a moment.");
  }

  const second = await add();
  if (second.error) return fail(plainDbError(second.error, TRY_AGAIN));
  if (second.data !== "added" && second.data !== "already_member") {
    return fail("The account was made, but it wasn't ready yet. Try again in a minute.");
  }
  const titled = await setDesignationByEmail(supabase, ctx.brand.id, parsed.data.email, title.choice);
  refresh();
  if (!created.ok) return ok(`${parsed.data.email} already had an AssetNXG account and can sign in now with their own password.${titled}`);

  const result = await deliver(ctx, supabase, origin, {
    kind: "created",
    userId: created.userId,
    email: parsed.data.email,
    name: parsed.data.full_name,
    phone: parsed.data.phone || null,
    roles,
    departmentId: department ?? null,
    password,
  });
  return result.success && titled ? { ...result, success: result.success + titled } : result;
}

/** Mark the temporary password, email it, and hand the details back to
 *  show once. */
async function deliver(
  ctx: { brand: { id: string; name: string }; timeZone: string },
  supabase: Awaited<ReturnType<typeof requireAdmin>>["supabase"],
  origin: string,
  who: {
    kind: AccountDetails["kind"];
    userId: string;
    email: string;
    name: string | null;
    phone: string | null;
    roles: readonly AppRole[];
    departmentId: string | null;
    password: string;
  },
): Promise<PersonResult> {
  const [d, dept] = await Promise.all([
    deliverSignInDetails({ supabase, orgId: ctx.brand.id, orgName: ctx.brand.name, userId: who.userId, email: who.email, personName: who.name, password: who.password, origin, timeZone: ctx.timeZone }),
    who.departmentId
      ? supabase.from("departments").select("name").eq("organization_id", ctx.brand.id).eq("id", who.departmentId).maybeSingle()
      : Promise.resolve(null),
  ]);
  const what = who.kind === "created" ? "Account created" : "New temporary password";
  return {
    ...ok(d.emailed ? `${what} for ${who.email}; sign-in details emailed.` : `${what} for ${who.email}; the email couldn't be sent.`),
    account: {
      kind: who.kind,
      orgName: ctx.brand.name,
      name: who.name,
      email: who.email,
      phone: who.phone,
      roles: who.roles.length ? roleSummary(who.roles) : null,
      department: dept?.data?.name ?? null,
      tempPassword: who.password,
      validUntil: d.validUntil,
      signInUrl: d.signInUrl,
      emailed: d.emailed,
    },
  };
}

/** The designation chosen on the form, as an id: a new one is added to the
 *  client's list first (or the existing one with that name is used). */
async function resolveDesignation(
  supabase: Awaited<ReturnType<typeof requireAdmin>>["supabase"],
  orgId: string,
  choice: DesignationChoice,
): Promise<{ id: string | null } | { error: string }> {
  if (choice.kind === "none") return { id: null };
  if (choice.kind === "existing") return { id: choice.id };
  const added = await supabase.from("designations").insert({ organization_id: orgId, name: choice.name }).select("id").single();
  if (!added.error) return { id: added.data.id };
  if (added.error.code !== "23505") return { error: plainDbError(added.error, TRY_AGAIN) };
  // Already on the list (names ignore case): use that one.
  const existing = await supabase.from("designations").select("id").eq("organization_id", orgId).eq("name", choice.name).maybeSingle();
  return existing.data ? { id: existing.data.id } : { error: TRY_AGAIN };
}

/** After adding someone: set their designation. Returns "" when done, or a
 *  sentence to add to the message when it couldn't be saved. */
async function setDesignationByEmail(
  supabase: Awaited<ReturnType<typeof requireAdmin>>["supabase"],
  orgId: string,
  email: string,
  choice: DesignationChoice,
): Promise<string> {
  if (choice.kind === "none") return "";
  const notSaved = " Their designation wasn't saved: edit them to set it.";
  const title = await resolveDesignation(supabase, orgId, choice);
  if ("error" in title) return notSaved;
  const member = await supabase
    .from("memberships")
    .select("id, profile:profiles!memberships_user_id_fkey!inner(email)")
    .eq("organization_id", orgId)
    .eq("profile.email", email)
    .maybeSingle();
  if (member.error || !member.data) return notSaved;
  const { error } = await supabase.from("memberships").update({ designation_id: title.id }).eq("id", member.data.id).eq("organization_id", orgId);
  return error ? notSaved : "";
}

/** Change a person's designation, roles and department. Your own roles can't change. */
export async function updatePerson(membershipId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ctx, supabase } = await requireAdmin();
  if (!z.uuid().safeParse(membershipId).success) return fail(TRY_AGAIN);

  const current = await supabase
    .from("memberships")
    .select("user_id, roles")
    .eq("id", membershipId)
    .eq("organization_id", ctx.brand.id)
    .eq("support_access", false)
    .maybeSingle();
  if (current.error) return fail(TRY_AGAIN);
  if (!current.data) return fail("This person is no longer in the organisation. Refresh the page.");

  const department = optionalId(formData, "department_id");
  if (department === undefined) return fail("Choose a department from the list.");

  const choice = parseDesignationChoice(text(formData, "designation_id"), text(formData, "new_designation"));
  if ("error" in choice) return fail(choice.error);
  const title = await resolveDesignation(supabase, ctx.brand.id, choice.choice);
  if ("error" in title) return fail(title.error);

  const isMe = current.data.user_id === ctx.user.id;
  const offered = roleGroupsFor(ctx.modules).flatMap((g) => g.roles.map((r) => r.role));
  const roles = isMe
    ? current.data.roles
    : mergeRoles(parseAssignableRoles(formData.getAll("roles"), ctx.modules), current.data.roles, offered);
  if (roles.length === 0) return fail("Choose at least one role.");

  const { error } = await supabase
    .from("memberships")
    .update(isMe ? { designation_id: title.id, department_id: department } : { roles, designation_id: title.id, department_id: department })
    .eq("id", membershipId)
    .eq("organization_id", ctx.brand.id);
  if (error) return fail(plainDbError(error, TRY_AGAIN));

  refresh();
  return ok("Saved.");
}

/** Take a person out of this organisation (their account stays). */
export async function removePerson(membershipId: string): Promise<ActionState> {
  const { ctx, supabase } = await requireAdmin();
  if (!z.uuid().safeParse(membershipId).success) return fail(TRY_AGAIN);

  const { data, error } = await supabase
    .from("memberships")
    .delete()
    .eq("id", membershipId)
    .eq("organization_id", ctx.brand.id)
    .eq("support_access", false)
    .select("id");
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  if (!data?.length) return fail("This person is no longer in the organisation. Refresh the page.");

  refresh();
  return ok("Removed. Their access to this organisation has ended.");
}

/** A new temporary password for someone who hasn't set their own yet. */
export async function resendInvite(userId: string): Promise<PersonResult> {
  const { ctx, supabase } = await requireAdmin();
  if (!z.uuid().safeParse(userId).success) return fail(TRY_AGAIN);

  // Only someone in this client, not a support login, who hasn't chosen their
  // own password (the database checks again when marking).
  const member = await supabase
    .from("memberships")
    .select("roles, department_id, profile:profiles!memberships_user_id_fkey(email, full_name, phone, first_signed_in_at, is_support, must_set_password)")
    .eq("organization_id", ctx.brand.id)
    .eq("user_id", userId)
    .eq("support_access", false)
    .maybeSingle();
  const profile = member.data?.profile;
  if (member.error || !profile?.email || profile.is_support) return fail(TRY_AGAIN);
  if (profile.first_signed_in_at && !profile.must_set_password) {
    return fail("They have already set their own password. They can sign in, or use Forgot password.");
  }

  const password = makeTempPassword({ email: profile.email, name: profile.full_name });
  const reset = await setTemporaryPassword(userId, password);
  if (!reset.ok) {
    console.error("temporary password not set", reset.message);
    return fail("A new temporary password couldn't be set. Try again in a moment.");
  }
  return deliver(ctx, supabase, await requestOrigin(), {
    kind: "renewed",
    userId,
    email: profile.email,
    name: profile.full_name,
    phone: profile.phone,
    roles: member.data?.roles ?? [],
    departmentId: member.data?.department_id ?? null,
    password,
  });
}

// ───────────── Stand-ins (approvers on leave) ─────────────

/** Someone approves in this person's place between two dates (06 §B). */
export async function addStandIn(fromUserId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ctx, supabase } = await requireAdmin();
  const toUserId = text(formData, "to_user_id");
  if (!z.uuid().safeParse(fromUserId).success) return fail(TRY_AGAIN);
  if (!z.uuid().safeParse(toUserId).success) return fail("Choose who stands in.");

  const startsOn = parseDisplayDate(text(formData, "starts_on"));
  const endsOn = parseDisplayDate(text(formData, "ends_on"));
  if (!startsOn) return fail("Enter the first day as DD-MM-YYYY.");
  if (!endsOn) return fail("Enter the last day as DD-MM-YYYY.");
  if (daysBetween(startsOn, endsOn) < 0) return fail("The last day is before the first day.");
  if (daysBetween(startsOn, endsOn) > 366) return fail("A stand-in can cover up to a year. Choose a shorter period.");
  if (daysBetween(todayIso(ctx.timeZone), endsOn) < 0) return fail("The last day has already passed.");

  const reason = text(formData, "reason");
  if (reason.length > 200) return fail("Keep the reason under 200 characters.");

  const { error } = await supabase.from("approval_delegations").insert({
    organization_id: ctx.brand.id,
    from_user_id: fromUserId,
    to_user_id: toUserId,
    starts_on: startsOn,
    ends_on: endsOn,
    reason: reason || null,
  });
  if (error) return fail(plainDbError(error, TRY_AGAIN));

  refresh();
  return ok("Stand-in added.");
}

export async function removeStandIn(id: string): Promise<ActionState> {
  const { ctx, supabase } = await requireAdmin();
  if (!z.uuid().safeParse(id).success) return fail(TRY_AGAIN);

  const { data, error } = await supabase
    .from("approval_delegations")
    .delete()
    .eq("id", id)
    .eq("organization_id", ctx.brand.id)
    .select("id");
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  if (!data?.length) return fail("This stand-in no longer exists. Refresh the page.");

  refresh();
  return ok("Stand-in removed.");
}

// ───────────── Designations ─────────────

/** Add (id = null) or rename a designation on the client's list. */
export async function saveDesignation(id: string | null, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ctx, supabase } = await requireAdmin();
  if (id !== null && !z.uuid().safeParse(id).success) return fail(TRY_AGAIN);
  const name = cleanDesignationName(text(formData, "name"));
  const problem = designationNameProblem(name);
  if (problem) return fail(problem);
  const duplicate = `“${name}” is already on the list.`;

  if (id === null) {
    const { error } = await supabase.from("designations").insert({ organization_id: ctx.brand.id, name });
    if (error) return fail(plainDbError(error, TRY_AGAIN, duplicate));
    refresh();
    return ok(`${name} added.`);
  }
  const { data, error } = await supabase.from("designations").update({ name }).eq("id", id).eq("organization_id", ctx.brand.id).select("id");
  if (error) return fail(plainDbError(error, TRY_AGAIN, duplicate));
  if (!data?.length) return fail("This designation no longer exists. Refresh the page.");
  refresh();
  return ok("Saved. Everyone with it shows the new name.");
}

/** Take a designation off the list; the people who had it are left with none. */
export async function deleteDesignation(id: string): Promise<ActionState> {
  const { ctx, supabase } = await requireAdmin();
  if (!z.uuid().safeParse(id).success) return fail(TRY_AGAIN);
  const { data, error } = await supabase.from("designations").delete().eq("id", id).eq("organization_id", ctx.brand.id).select("name");
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  if (!data?.length) return fail("This designation no longer exists. Refresh the page.");
  refresh();
  return ok(`${data[0].name} removed from the list.`);
}

// ───────────── Departments ─────────────

const departmentSchema = z.object({
  name: z.string().min(1, "Enter the department's name.").max(80, "Keep the name under 80 characters."),
  description: z.string().max(500, "Keep the description under 500 characters."),
});

/** Add (id = null) or edit a department. */
export async function saveDepartment(id: string | null, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ctx, supabase } = await requireAdmin();
  if (id !== null && !z.uuid().safeParse(id).success) return fail(TRY_AGAIN);

  const parsed = departmentSchema.safeParse({
    name: text(formData, "name"),
    description: text(formData, "description"),
  });
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Check the details.");

  const parent = optionalId(formData, "parent_id");
  const head = optionalId(formData, "head_user_id");
  if (parent === undefined || head === undefined) return fail("Choose from the lists.");

  const values = {
    name: parsed.data.name,
    description: parsed.data.description || null,
    parent_id: parent,
    head_user_id: head,
  };
  const duplicate = `There is already a department called “${parsed.data.name}”.`;

  if (id === null) {
    const { error } = await supabase.from("departments").insert({ ...values, organization_id: ctx.brand.id });
    if (error) return fail(plainDbError(error, TRY_AGAIN, duplicate));
    refresh();
    return ok(`${parsed.data.name} added.`);
  }

  const { data, error } = await supabase
    .from("departments")
    .update(values)
    .eq("id", id)
    .eq("organization_id", ctx.brand.id)
    .select("id");
  if (error) return fail(plainDbError(error, TRY_AGAIN, duplicate));
  if (!data?.length) return fail("This department no longer exists. Refresh the page.");
  refresh();
  return ok("Saved.");
}

/** Make a person the head of a department (userId), or leave it with no
 *  head (null). The database checks they are staff of this client. */
export async function setDepartmentHead(departmentId: string, userId: string | null): Promise<ActionState> {
  const { ctx, supabase } = await requireAdmin();
  if (!z.uuid().safeParse(departmentId).success) return fail(TRY_AGAIN);
  if (userId !== null && !z.uuid().safeParse(userId).success) return fail(TRY_AGAIN);
  const { data, error } = await supabase
    .from("departments")
    .update({ head_user_id: userId })
    .eq("id", departmentId)
    .eq("organization_id", ctx.brand.id)
    .select("name");
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  if (!data?.length) return fail("This department no longer exists. Refresh the page.");
  refresh();
  return ok(userId ? `Head of ${data[0].name} set. Its requisitions go to them now.` : `${data[0].name} has no head now.`);
}

export async function deleteDepartment(id: string): Promise<ActionState> {
  const { ctx, supabase } = await requireAdmin();
  if (!z.uuid().safeParse(id).success) return fail(TRY_AGAIN);

  const { data, error } = await supabase
    .from("departments")
    .delete()
    .eq("id", id)
    .eq("organization_id", ctx.brand.id)
    .select("id");
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  if (!data?.length) return fail("This department no longer exists. Refresh the page.");
  refresh();
  return ok("Department deleted.");
}
