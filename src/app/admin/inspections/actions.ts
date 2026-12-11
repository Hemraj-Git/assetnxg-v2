"use server";

import { refresh } from "next/cache";
import { requireAdminModule } from "@/lib/auth";
import { parseDisplayDate } from "@/lib/dates";
import { plainDbError } from "@/lib/db-errors";
import { firstIssue, reasonSchema } from "@/lib/schemas/common";
import { assignInspectionSchema, conductSchema, createInspectionSchema, type ConductValues, type CreateInspectionValues } from "@/lib/schemas/inspection";
import { TRY_AGAIN, fail, isId, ok, type ActionState } from "@/lib/form-actions";
import { readAnswers, type Answers } from "@/lib/inspections";

// Inspections from the desk (Admins, Inspections module). The database
// numbers them, checks "Can start from" and the closing rules, works out the
// result, makes the corrective job when one fails, the next one when
// scheduled, and tells the inspector.

export type { ActionState };

const GONE = "This inspection was changed or removed meanwhile. Refresh the page.";

/** A picker's value: "" → null, an id → the id, anything else → undefined. */
const idOrNull = (v: string): string | null | undefined => (v ? (isId(v) ? v : undefined) : null);

export async function createInspection(input: CreateInspectionValues): Promise<ActionState> {
  const { ctx, supabase } = await requireAdminModule("inspections");
  // The same rules as the dialog (src/lib/schemas/inspection.ts).
  const checked = createInspectionSchema.safeParse(input);
  if (!checked.success) return fail(firstIssue(checked.error));
  const v = checked.data;
  const templateId = idOrNull(v.templateId);
  if (!templateId) return fail("Choose the inspection checklist.");
  const assetId = idOrNull(v.assetId);
  const roomId = idOrNull(v.roomId);
  const assignee = idOrNull(v.assignedTo);
  if (assetId === undefined || roomId === undefined || assignee === undefined) return fail("Choose from the lists.");
  const due = parseDisplayDate(v.dueOn.trim())!;
  const title = v.title.trim();
  const instructions = v.instructions.trim();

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
  const assignChecked = assignInspectionSchema.safeParse({ assignedTo: userId, instructions: typeof instructions === "string" ? instructions : "" });
  if (!assignChecked.success) return fail(firstIssue(assignChecked.error));
  const note = assignChecked.data.instructions.trim();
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
export async function conductInspection(id: string, complete: boolean, input: ConductValues): Promise<ActionState> {
  const { ctx, supabase } = await requireAdminModule("inspections");
  if (!isId(id)) return fail(TRY_AGAIN);
  // The same rules as the dialog (src/lib/schemas/inspection.ts).
  const checked = conductSchema.safeParse(input);
  if (!checked.success) return fail(firstIssue(checked.error));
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
    const value = checked.data.answers[key]?.value ?? "";
    const remarks = (checked.data.answers[key]?.remarks ?? "").trim();
    const photo = before[key]?.photo;
    if (value || remarks || photo) answers[key] = { ...(value ? { value } : {}), ...(remarks ? { remarks } : {}), ...(photo ? { photo } : {}) };
  }
  const remarks = checked.data.remarks.trim();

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
  const reasonChecked = reasonSchema(true, 300, "Say why the inspection is cancelled.").safeParse({ reason: typeof reason === "string" ? reason : "" });
  if (!reasonChecked.success) return fail(firstIssue(reasonChecked.error));
  const why = reasonChecked.data.reason.trim();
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
