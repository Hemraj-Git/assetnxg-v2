"use server";

import { refresh } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { parseDisplayDate } from "@/lib/dates";
import { plainDbError } from "@/lib/db-errors";
import { firstIssue, reasonSchema } from "@/lib/schemas/common";
import { createWorkSchema, editWorkSchema, resolveSchema, type CreateWorkValues, type EditWorkValues, type ResolveValues } from "@/lib/schemas/work";
import { TRY_AGAIN, fail, isId, ok, type ActionState } from "@/lib/form-actions";
import { WORK_KINDS, WORK_MODULE, parseParts, type WorkKind } from "@/lib/work-orders";

// Work orders from the desk (Admins). The database numbers a job when it is
// first assigned, checks the status flow, the "Can start from" window and the
// closing rules, moves the asset's status and tells the person assigned.

export type { ActionState };

const GONE = "This job was changed or removed meanwhile. Refresh the page.";

/** A picker's value: "" → null, an id → the id, anything else → undefined. */
const idOrNull = (v: string): string | null | undefined => (v ? (isId(v) ? v : undefined) : null);

/** Add a job of one kind. Assigning now gives it its number straight away. */
export async function createWorkOrder(input: CreateWorkValues): Promise<ActionState> {
  const { ctx, supabase } = await requireAdmin();
  // The same rules as the dialog (src/lib/schemas/work.ts).
  const checked = createWorkSchema.safeParse(input);
  if (!checked.success) return fail(firstIssue(checked.error));
  const v = checked.data;
  const kind: WorkKind = v.kind;
  if (!WORK_KINDS.includes(kind) || !ctx.modules.includes(WORK_MODULE[kind])) return fail(TRY_AGAIN);
  const parsed = { data: { title: v.title.trim(), issue_logged: v.issueLogged.trim(), instructions: v.instructions.trim() } };

  const assetId = idOrNull(v.assetId);
  const roomId = idOrNull(v.roomId);
  const assignee = idOrNull(v.assignedTo);
  const templateId = idOrNull(v.templateId);
  if (assetId === undefined || roomId === undefined || assignee === undefined || templateId === undefined) {
    return fail("Choose from the lists.");
  }
  const priority = v.priority;
  const due = parseDisplayDate(v.dueOn.trim())!;

  const { data, error } = await supabase
    .from("work_orders")
    .insert({
      organization_id: ctx.brand.id,
      kind,
      title: parsed.data.title,
      asset_id: kind === "housekeeping" ? null : assetId,
      room_id: roomId,
      priority,
      due_on: due,
      assigned_to: assignee,
      template_id: kind === "preventive" ? templateId : null,
      issue_logged: parsed.data.issue_logged || null,
      instructions: parsed.data.instructions || null,
    })
    .select("code")
    .single();
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return ok(data.code ? `${data.code} created and assigned.` : "Job created. It gets its number when you assign someone.");
}

/** Assign or reassign (the database numbers it on first assignment). */
export async function assignWorkOrder(id: string, userId: string): Promise<ActionState> {
  const { ctx, supabase } = await requireAdmin();
  if (!isId(id) || !isId(userId)) return fail("Choose someone from the list.");
  const { data, error } = await supabase
    .from("work_orders")
    .update({ assigned_to: userId })
    .eq("id", id)
    .eq("organization_id", ctx.brand.id)
    .select("code");
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  if (!data?.length) return fail(GONE);
  refresh();
  return ok(`${data[0].code} assigned. They've been notified.`);
}

/** Title, priority, due date and the office's notes. */
export async function updateWorkOrder(id: string, input: EditWorkValues): Promise<ActionState> {
  const { ctx, supabase } = await requireAdmin();
  if (!isId(id)) return fail(TRY_AGAIN);
  // The same rules as the dialog (src/lib/schemas/work.ts).
  const checked = editWorkSchema.safeParse(input);
  if (!checked.success) return fail(firstIssue(checked.error));
  const v = checked.data;
  const parsed = { data: { title: v.title.trim(), issue_logged: v.issueLogged.trim(), instructions: v.instructions.trim() } };
  const priority = v.priority;
  const due = parseDisplayDate(v.dueOn.trim())!;

  const { data, error } = await supabase
    .from("work_orders")
    .update({
      title: parsed.data.title,
      priority,
      due_on: due,
      issue_logged: parsed.data.issue_logged || null,
      instructions: parsed.data.instructions || null,
    })
    .eq("id", id)
    .eq("organization_id", ctx.brand.id)
    .select("id");
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  if (!data?.length) return fail(GONE);
  refresh();
  return ok("Saved.");
}

/** Corrective: "Log breakdown resolution" → Complete and return to service. */
export async function resolveBreakdown(id: string, input: ResolveValues): Promise<ActionState> {
  const { ctx, supabase } = await requireAdmin();
  if (!isId(id)) return fail(TRY_AGAIN);
  // The same rules as the dialog (src/lib/schemas/work.ts).
  const checked = resolveSchema.safeParse(input);
  if (!checked.success) return fail(firstIssue(checked.error));
  const diagnosis = checked.data.diagnosis.trim();
  const solution = checked.data.solution.trim();
  const parts = parseParts(checked.data.parts);
  if ("error" in parts) return fail(parts.error);

  const { data, error } = await supabase
    .from("work_orders")
    .update({ diagnosis: diagnosis || null, solution, parts_used: parts, status: "completed" })
    .eq("id", id)
    .eq("organization_id", ctx.brand.id)
    .eq("kind", "corrective")
    .select("code");
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  if (!data?.length) return fail(GONE);
  refresh();
  return ok(`${data[0].code} completed. The asset is back in service.`);
}

/** Housekeeping from the desk: start cleaning, or mark it done. */
export async function setCleaningStatus(id: string, status: "in_progress" | "completed"): Promise<ActionState> {
  const { ctx, supabase } = await requireAdmin();
  if (!isId(id) || (status !== "in_progress" && status !== "completed")) return fail(TRY_AGAIN);
  const { data, error } = await supabase
    .from("work_orders")
    .update({ status })
    .eq("id", id)
    .eq("organization_id", ctx.brand.id)
    .eq("kind", "housekeeping")
    .select("code");
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  if (!data?.length) return fail(GONE);
  refresh();
  return ok(status === "completed" ? `${data[0].code} marked done.` : `${data[0].code} started.`);
}

/** Cancel with a reason (jobs are never deleted). */
export async function cancelWorkOrder(id: string, reason: string): Promise<ActionState> {
  const { ctx, supabase } = await requireAdmin();
  if (!isId(id)) return fail(TRY_AGAIN);
  const checked = reasonSchema(true, 300, "Say why the job is cancelled.").safeParse({ reason: typeof reason === "string" ? reason : "" });
  if (!checked.success) return fail(firstIssue(checked.error));
  const why = checked.data.reason.trim();
  const { data, error } = await supabase
    .from("work_orders")
    .update({ status: "cancelled", cancel_reason: why })
    .eq("id", id)
    .eq("organization_id", ctx.brand.id)
    .select("id");
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  if (!data?.length) return fail(GONE);
  refresh();
  return ok("Job cancelled.");
}
