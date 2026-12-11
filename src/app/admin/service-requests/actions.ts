"use server";

import { refresh } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { parseDisplayDate } from "@/lib/dates";
import { plainDbError } from "@/lib/db-errors";
import { firstIssue, reasonSchema } from "@/lib/schemas/common";
import { makeJobSchema, raiseRequestSchema, slaHoursSchema, type MakeJobValues, type RaiseRequestValues, type SlaHoursValues } from "@/lib/schemas/request";
import { TRY_AGAIN, fail, isId, ok, type ActionState } from "@/lib/form-actions";
import { requestModule, type RequestKind } from "@/lib/service-requests";

// Service requests from the desk (Admins). The database numbers them,
// stamps who raised them, locks the priority to the equipment, sets the SLA
// deadline, tells Admins, makes the job and moves the request with it.

export type { ActionState };

/** Raise a request on someone's behalf (the desk is the requester). */
export async function raiseRequest(input: RaiseRequestValues): Promise<ActionState> {
  const { ctx, supabase } = await requireAdmin();
  // The same rules as the dialog (src/lib/schemas/request.ts); the database
  // checks the equipment is in the room.
  const checked = raiseRequestSchema().safeParse(input);
  if (!checked.success) return fail(firstIssue(checked.error));
  const v = checked.data;
  const kind: RequestKind = v.kind;
  if (!ctx.modules.includes(requestModule(kind))) return fail(TRY_AGAIN);
  const roomId = v.roomId;
  if (!isId(roomId)) return fail("Choose the room.");
  const assetId = v.assetId ? (isId(v.assetId) ? v.assetId : undefined) : null;
  if (assetId === undefined) return fail("Choose the equipment from the list.");
  const description = v.description.trim();
  const title = v.title.trim();
  const priority = v.priority;

  const { data, error } = await supabase
    .from("service_requests")
    .insert({ organization_id: ctx.brand.id, kind, room_id: roomId, asset_id: assetId, description, title, priority })
    .select("code")
    .single();
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return ok(`${data.code} raised.`);
}

/** Make the request's job (corrective or cleaning); assigning now starts it. */
export async function makeJob(requestId: string, input: MakeJobValues): Promise<ActionState> {
  const { ctx, supabase } = await requireAdmin();
  if (!isId(requestId)) return fail(TRY_AGAIN);
  // The same rules as the dialog (src/lib/schemas/request.ts).
  const checked = makeJobSchema.safeParse(input);
  if (!checked.success) return fail(firstIssue(checked.error));
  const assignee = checked.data.assignedTo ? (isId(checked.data.assignedTo) ? checked.data.assignedTo : undefined) : null;
  if (assignee === undefined) return fail("Choose someone from the list.");
  const due = checked.data.dueOn.trim() ? parseDisplayDate(checked.data.dueOn.trim()) : null;
  const instructions = checked.data.instructions.trim();

  const { error } = await supabase.rpc("request_to_job", {
    p_org: ctx.brand.id,
    p_request: requestId,
    p_assignee: assignee ?? undefined,
    p_due: due ?? undefined,
    p_instructions: instructions || undefined,
  });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return ok(assignee ? "Job created and assigned. The request is now in progress." : "Job created. Assign someone in Work orders to start it.");
}

/** Close without a job; the requester sees the reason. */
export async function dismissRequest(requestId: string, reason: string): Promise<ActionState> {
  const { ctx, supabase } = await requireAdmin();
  if (!isId(requestId)) return fail(TRY_AGAIN);
  const reasonChecked = reasonSchema(true, 300, "Say why the request is closed. The requester will see it.").safeParse({ reason: typeof reason === "string" ? reason : "" });
  if (!reasonChecked.success) return fail(firstIssue(reasonChecked.error));
  const why = reasonChecked.data.reason.trim();
  const { error } = await supabase.rpc("dismiss_request", { p_org: ctx.brand.id, p_request: requestId, p_reason: why });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return ok("Request closed. The requester has been told why.");
}

/** SLA hours per priority; new requests only. */
export async function saveSlaHours(input: SlaHoursValues): Promise<ActionState> {
  const { ctx, supabase } = await requireAdmin();
  // The same rules as the dialog (src/lib/schemas/request.ts).
  const checked = slaHoursSchema.safeParse(input);
  if (!checked.success) return fail(firstIssue(checked.error));
  const [critical, high, medium, low] = (["critical", "high", "medium", "low"] as const).map((k) => Number(checked.data[k].trim()));
  const { error } = await supabase.rpc("set_sla_hours", { p_org: ctx.brand.id, p_critical: critical, p_high: high, p_medium: medium, p_low: low });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return ok("SLA hours saved. They apply to new requests; existing ones keep their deadlines.");
}
