"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { SLA_PRIORITIES, type SlaPriority } from "@/lib/categories";
import { parseDisplayDate } from "@/lib/dates";
import { plainDbError } from "@/lib/db-errors";
import { TRY_AGAIN, fail, isId, ok, optionalId, text, type ActionState } from "@/lib/form-actions";
import { WORK_KINDS, WORK_MODULE, parseParts, type WorkKind } from "@/lib/work-orders";

// Work orders from the desk (Admins). The database numbers a job when it is
// first assigned, checks the status flow, the "Can start from" window and the
// closing rules, moves the asset's status and tells the person assigned.

export type { ActionState };

const GONE = "This job was changed or removed meanwhile. Refresh the page.";

const details = z.object({
  title: z.string().min(1, "Give the job a short title.").max(160, "Keep the title under 160 characters."),
  issue_logged: z.string().max(2000, "Keep the description under 2,000 characters."),
  instructions: z.string().max(2000, "Keep the instructions under 2,000 characters."),
});

function priorityOf(formData: FormData): SlaPriority | null {
  const p = text(formData, "priority");
  return (SLA_PRIORITIES as readonly string[]).includes(p) ? (p as SlaPriority) : null;
}

/** Add a job of one kind. Assigning now gives it its number straight away. */
export async function createWorkOrder(kind: WorkKind, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ctx, supabase } = await requireAdmin();
  if (!WORK_KINDS.includes(kind) || !ctx.modules.includes(WORK_MODULE[kind])) return fail(TRY_AGAIN);

  const parsed = details.safeParse({
    title: text(formData, "title"),
    issue_logged: text(formData, "issue_logged"),
    instructions: text(formData, "instructions"),
  });
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Check the details.");

  const assetId = optionalId(formData, "asset_id");
  const roomId = optionalId(formData, "room_id");
  const assignee = optionalId(formData, "assigned_to");
  const templateId = optionalId(formData, "template_id");
  if (assetId === undefined || roomId === undefined || assignee === undefined || templateId === undefined) {
    return fail("Choose from the lists.");
  }
  if (kind === "housekeeping" && !roomId) return fail("Choose the room to clean.");
  if (kind !== "housekeeping" && !assetId && !roomId) return fail("Choose the asset, or the room if it isn't about one asset.");
  const priority = priorityOf(formData);
  if (!priority) return fail("Choose a priority.");
  const due = parseDisplayDate(text(formData, "due_on"));
  if (!due) return fail("Enter the due date as DD-MM-YYYY.");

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
export async function updateWorkOrder(id: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ctx, supabase } = await requireAdmin();
  if (!isId(id)) return fail(TRY_AGAIN);
  const parsed = details.safeParse({
    title: text(formData, "title"),
    issue_logged: text(formData, "issue_logged"),
    instructions: text(formData, "instructions"),
  });
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Check the details.");
  const priority = priorityOf(formData);
  if (!priority) return fail("Choose a priority.");
  const due = parseDisplayDate(text(formData, "due_on"));
  if (!due) return fail("Enter the due date as DD-MM-YYYY.");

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
export async function resolveBreakdown(id: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ctx, supabase } = await requireAdmin();
  if (!isId(id)) return fail(TRY_AGAIN);
  const diagnosis = text(formData, "diagnosis");
  const solution = text(formData, "solution");
  if (!solution) return fail("Say what was done to fix it.");
  if (diagnosis.length > 2000 || solution.length > 2000) return fail("Keep each note under 2,000 characters.");
  const parts = parseParts(text(formData, "parts"));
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
  const why = typeof reason === "string" ? reason.trim() : "";
  if (!why) return fail("Say why the job is cancelled.");
  if (why.length > 300) return fail("Keep the reason under 300 characters.");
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
