"use server";

import { refresh } from "next/cache";
import { requireAdminModule } from "@/lib/auth";
import { plainDbError } from "@/lib/db-errors";
import { TRY_AGAIN, fail, isId, ok, text, type ActionState } from "@/lib/form-actions";
import { STEP_ROLES, parseAmount, type Route, type Stage } from "@/lib/procurement";
import type { Database } from "@/lib/supabase/database.types";

// "Who approves what" (Admins, procurement module). Every change is in the
// audit log; requests already sent keep the steps they started with.

type AppRole = Database["public"]["Enums"]["app_role"];

export type StepInput = {
  id: string | null;
  route: Route;
  stage: Stage;
  label: string;
  approverKind: "department_head" | "role";
  roles: string[];
  amountFrom: string;
  amountTo: string;
};

/** Add a step at the end of its stage, or change one. */
export async function saveStep(input: StepInput): Promise<ActionState> {
  const { ctx, supabase } = await requireAdminModule("procurement");
  if (input.id !== null && !isId(input.id)) return fail(TRY_AGAIN);
  if (input.route !== "standard" && input.route !== "urgent") return fail(TRY_AGAIN);
  if (input.stage !== "need" && input.stage !== "spend" && input.stage !== "po" && input.stage !== "payment") return fail(TRY_AGAIN);
  // Purchase-order and payment steps are the same for both routes; they are kept as "standard".
  if ((input.stage === "po" || input.stage === "payment") && input.route !== "standard") return fail(TRY_AGAIN);
  const label = String(input.label ?? "").trim();
  if (!label) return fail("Name the step, e.g. \"Accounts\".");
  if (label.length > 80) return fail("Keep the name under 80 characters.");
  const kind = input.approverKind === "role" ? "role" : "department_head";
  const roles = kind === "role" ? [...new Set((input.roles ?? []).filter((r): r is AppRole => (STEP_ROLES as readonly string[]).includes(r)))] : [];
  if (kind === "role" && roles.length === 0) return fail("Choose at least one role that approves this step.");
  const from = parseAmount(String(input.amountFrom ?? ""));
  const to = parseAmount(String(input.amountTo ?? ""));
  if (from === "bad" || to === "bad") return fail("Enter amounts as numbers, for example 1,00,000.");
  if (to === 0) return fail("\"Up to\" must be more than 0, or left blank.");
  if (from !== null && to !== null && from >= to) return fail("\"Above\" must be less than \"up to\".");

  const values = { label, approver_kind: kind, roles, amount_from: from, amount_to: to };
  if (input.id) {
    const { data, error } = await supabase.from("approval_steps").update(values).eq("id", input.id).eq("organization_id", ctx.brand.id).select("id");
    if (error) return fail(plainDbError(error, TRY_AGAIN));
    if (!data?.length) return fail("That step was changed or removed meanwhile. Refresh the page.");
  } else {
    const { data: last } = await supabase
      .from("approval_steps")
      .select("position")
      .eq("organization_id", ctx.brand.id)
      .eq("route", input.route)
      .eq("stage", input.stage)
      .order("position", { ascending: false })
      .limit(1)
      .maybeSingle();
    const position = (last?.position ?? 0) + 1;
    if (position > 20) return fail("Up to 20 steps in one stage.");
    const { error } = await supabase
      .from("approval_steps")
      .insert({ ...values, organization_id: ctx.brand.id, route: input.route, stage: input.stage, position });
    if (error) return fail(plainDbError(error, TRY_AGAIN));
  }
  refresh();
  return ok(input.id ? "Step saved. Requests already sent keep their steps." : "Step added. It applies to requests sent from now on.");
}

/** Move a step one place up or down within its stage. */
export async function moveStep(id: string, direction: "up" | "down"): Promise<ActionState> {
  const { ctx, supabase } = await requireAdminModule("procurement");
  if (!isId(id)) return fail(TRY_AGAIN);
  const { data: s } = await supabase.from("approval_steps").select("id, route, stage, position").eq("id", id).eq("organization_id", ctx.brand.id).maybeSingle();
  if (!s) return fail("That step was removed meanwhile. Refresh the page.");
  const { data: list } = await supabase
    .from("approval_steps")
    .select("id, position")
    .eq("organization_id", ctx.brand.id)
    .eq("route", s.route)
    .eq("stage", s.stage)
    .order("position");
  const steps = list ?? [];
  const i = steps.findIndex((x) => x.id === id);
  const j = direction === "up" ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= steps.length) return ok("");
  // Renumber the stage 1…n with the two swapped.
  [steps[i], steps[j]] = [steps[j], steps[i]];
  for (const [n, x] of steps.entries()) {
    if (x.position === n + 1) continue;
    const { error } = await supabase.from("approval_steps").update({ position: n + 1 }).eq("id", x.id);
    if (error) return fail(plainDbError(error, TRY_AGAIN));
  }
  refresh();
  return ok("Order saved.");
}

/** Switch a step on or off (off: skipped for new requests). */
export async function setStepActive(id: string, active: boolean): Promise<ActionState> {
  const { ctx, supabase } = await requireAdminModule("procurement");
  if (!isId(id)) return fail(TRY_AGAIN);
  const { error } = await supabase.from("approval_steps").update({ active: Boolean(active) }).eq("id", id).eq("organization_id", ctx.brand.id);
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return ok(active ? "Step switched on for new requests." : "Step switched off. New requests skip it.");
}

/** Remove a step (requests already sent keep their copy). */
export async function removeStep(id: string): Promise<ActionState> {
  const { ctx, supabase } = await requireAdminModule("procurement");
  if (!isId(id)) return fail(TRY_AGAIN);
  const { data, error } = await supabase.from("approval_steps").delete().eq("id", id).eq("organization_id", ctx.brand.id).select("id");
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  if (!data?.length) return fail("That step was already removed. Refresh the page.");
  refresh();
  return ok("Step removed. Requests already sent keep their steps.");
}

/** The procurement rules: minimum quotes, one approval per person, reminders, tax. */
export async function saveRules(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ctx, supabase } = await requireAdminModule("procurement");
  const minQuotes = Number(formData.get("min_quotes"));
  const reminder = Number(formData.get("approval_reminder_days"));
  if (!Number.isInteger(minQuotes) || minQuotes < 1 || minQuotes > 10) return fail("Minimum quotations: 1 to 10.");
  if (!Number.isInteger(reminder) || reminder < 0 || reminder > 30) return fail("Reminder days: 0 (none) to 30.");
  const prefix = text(formData, "po_prefix").toUpperCase();
  if (prefix && !/^[A-Z0-9]+(-[A-Z0-9]+)*$/.test(prefix)) return fail("The number prefix: letters, digits and single hyphens, e.g. SOMSQP-PRO-01-FL5-PO.");
  if (prefix.length > 40) return fail("Keep the number prefix under 40 characters.");
  const ending = text(formData, "po_ending");
  if (ending && !/^[A-Za-z0-9]+(-[A-Za-z0-9]+)*$/.test(ending)) return fail("The number ending: letters, digits and single hyphens, e.g. v1.");
  if (ending.length > 20) return fail("Keep the number ending under 20 characters.");
  const terms = text(formData, "po_terms");
  const address = text(formData, "po_delivery_address");
  if (terms.length > 5000) return fail("Keep the terms under 5,000 characters.");
  if (address.length > 500) return fail("Keep the address under 500 characters.");
  const copies = [...new Set(formData.getAll("po_copy").filter((v): v is string => typeof v === "string" && isId(v)))].slice(0, 20);

  const { data: current } = await supabase.from("procurement_settings").select("number_prefixes").eq("organization_id", ctx.brand.id).maybeSingle();
  const prefixes = { ...((current?.number_prefixes as Record<string, string> | null) ?? {}) };
  if (prefix) prefixes.purchase_order = prefix;
  else delete prefixes.purchase_order;

  const { data, error } = await supabase
    .from("procurement_settings")
    .update({
      min_quotes: minQuotes,
      approval_reminder_days: reminder,
      one_approval_per_person: formData.get("one_approval_per_person") === "on",
      amount_includes_tax: formData.get("amount_includes_tax") === "on",
      number_prefixes: prefixes,
      po_number_ending: ending || null,
      po_terms: terms || null,
      po_delivery_address: address || null,
      po_copy_user_ids: copies,
    })
    .eq("organization_id", ctx.brand.id)
    .select("organization_id");
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  if (!data?.length) return fail(TRY_AGAIN);
  refresh();
  return ok("Rules saved.");
}
