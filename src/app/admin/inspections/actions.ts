"use server";

import { refresh } from "next/cache";
import { requireAdminModule } from "@/lib/auth";
import { parseDisplayDate } from "@/lib/dates";
import { plainDbError } from "@/lib/db-errors";
import { TRY_AGAIN, fail, isId, ok, optionalId, text, type ActionState } from "@/lib/form-actions";
import { readAnswers, type Answers } from "@/lib/inspections";

// Inspections from the desk (Admins, Inspections module). The database
// numbers them, checks "Can start from" and the closing rules, works out the
// result, makes the corrective job when one fails, the next one when
// scheduled, and tells the inspector.

export type { ActionState };

const GONE = "This inspection was changed or removed meanwhile. Refresh the page.";

export async function createInspection(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ctx, supabase } = await requireAdminModule("inspections");
  const templateId = optionalId(formData, "template_id");
  if (!templateId) return fail("Choose the inspection checklist.");
  const assetId = optionalId(formData, "asset_id");
  const roomId = optionalId(formData, "room_id");
  const assignee = optionalId(formData, "assigned_to");
  if (assetId === undefined || roomId === undefined || assignee === undefined) return fail("Choose from the lists.");
  if (!assetId && !roomId) return fail("Choose the asset, or the room if it isn't about one asset.");
  const due = parseDisplayDate(text(formData, "due_on"));
  if (!due) return fail("Enter the due date as DD-MM-YYYY.");
  const title = text(formData, "title");
  const instructions = text(formData, "instructions");
  if (title.length > 160) return fail("Keep the title under 160 characters.");
  if (instructions.length > 2000) return fail("Keep the instructions under 2,000 characters.");

  const { data, error } = await supabase
    .from("inspections")
    .insert({
      organization_id: ctx.brand.id,
      title,
      template_id: templateId,
      asset_id: assetId,
      room_id: assetId ? null : roomId,
      due_on: due,
      assigned_to: assignee,
      instructions: instructions || null,
    })
    .select("code")
    .single();
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return ok(`${data.code} created${assignee ? " and assigned" : ""}.`);
}

/** Assign or reassign, with instructions shown on the inspector's phone. */
export async function assignInspection(id: string, userId: string, instructions: string): Promise<ActionState> {
  const { ctx, supabase } = await requireAdminModule("inspections");
  if (!isId(id) || !isId(userId)) return fail("Choose someone from the list.");
  const note = typeof instructions === "string" ? instructions.trim() : "";
  if (note.length > 2000) return fail("Keep the instructions under 2,000 characters.");
  const { data, error } = await supabase
    .from("inspections")
    .update({ assigned_to: userId, instructions: note || null })
    .eq("id", id)
    .eq("organization_id", ctx.brand.id)
    .select("code");
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  if (!data?.length) return fail(GONE);
  refresh();
  return ok(`${data[0].code} assigned. They've been notified.`);
}

/** Conduct from the desk: each checkpoint's answer and "What is wrong";
 *  photos already taken in the field are kept. `complete` submits it. */
export async function conductInspection(id: string, complete: boolean, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ctx, supabase } = await requireAdminModule("inspections");
  if (!isId(id)) return fail(TRY_AGAIN);
  const current = await supabase
    .from("inspections")
    .select("checklist, responses, status")
    .eq("id", id)
    .eq("organization_id", ctx.brand.id)
    .maybeSingle();
  if (current.error || !current.data) return fail(GONE);

  const before = readAnswers(current.data.responses);
  const answers: Answers = {};
  const items = Array.isArray(current.data.checklist) ? (current.data.checklist as { key?: string }[]) : [];
  for (const item of items) {
    const key = String(item.key ?? "");
    if (!key) continue;
    const value = text(formData, `value:${key}`);
    const remarks = text(formData, `remarks:${key}`);
    if (value && !["pass", "fail", "na"].includes(value)) return fail(TRY_AGAIN);
    if (remarks.length > 500) return fail("Keep each note under 500 characters.");
    const photo = before[key]?.photo;
    if (value || remarks || photo) answers[key] = { ...(value ? { value } : {}), ...(remarks ? { remarks } : {}), ...(photo ? { photo } : {}) };
  }
  const remarks = text(formData, "remarks");
  if (remarks.length > 2000) return fail("Keep the remarks under 2,000 characters.");

  const { data, error } = await supabase
    .from("inspections")
    .update({
      responses: answers,
      remarks: remarks || null,
      ...(complete ? { status: "completed" as const } : current.data.status === "scheduled" ? { status: "in_progress" as const } : {}),
    })
    .eq("id", id)
    .eq("organization_id", ctx.brand.id)
    .select("code, result, corrective_job_id");
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  if (!data?.length) return fail(GONE);
  refresh();
  const r = data[0];
  if (!complete) return ok(`${r.code} saved. Submit it when every checkpoint is done.`);
  return ok(
    r.result === "fail"
      ? `${r.code} completed: Fail. A corrective job was made for what failed.`
      : `${r.code} completed: ${r.result === "pass" ? "Pass" : "Not applicable"}.`,
  );
}

export async function cancelInspection(id: string, reason: string): Promise<ActionState> {
  const { ctx, supabase } = await requireAdminModule("inspections");
  if (!isId(id)) return fail(TRY_AGAIN);
  const why = typeof reason === "string" ? reason.trim() : "";
  if (!why) return fail("Say why the inspection is cancelled.");
  if (why.length > 300) return fail("Keep the reason under 300 characters.");
  const { data, error } = await supabase
    .from("inspections")
    .update({ status: "cancelled", cancel_reason: why })
    .eq("id", id)
    .eq("organization_id", ctx.brand.id)
    .select("id");
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  if (!data?.length) return fail(GONE);
  refresh();
  return ok("Inspection cancelled.");
}
