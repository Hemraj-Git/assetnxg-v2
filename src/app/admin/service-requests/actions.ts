"use server";

import { refresh } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { SLA_PRIORITIES, type SlaPriority } from "@/lib/categories";
import { parseDisplayDate } from "@/lib/dates";
import { plainDbError } from "@/lib/db-errors";
import { TRY_AGAIN, fail, isId, ok, optionalId, text, type ActionState } from "@/lib/form-actions";
import { FORM_KINDS, parseSlaHour, requestModule, type RequestKind } from "@/lib/service-requests";

// Service requests from the desk (Admins). The database numbers them,
// stamps who raised them, locks the priority to the equipment, sets the SLA
// deadline, tells Admins, makes the job and moves the request with it.

export type { ActionState };

/** Raise a request on someone's behalf (the desk is the requester). */
export async function raiseRequest(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ctx, supabase } = await requireAdmin();
  const kind = text(formData, "kind") as RequestKind;
  if (!(FORM_KINDS as readonly string[]).includes(kind)) return fail("Choose Maintenance or Housekeeping.");
  if (!ctx.modules.includes(requestModule(kind))) return fail(TRY_AGAIN);
  const roomId = optionalId(formData, "room_id");
  const assetId = optionalId(formData, "asset_id");
  if (!roomId) return fail("Choose the room.");
  if (assetId === undefined) return fail("Choose the equipment from the list.");
  const description = text(formData, "description");
  if (!description) return fail("Describe the problem.");
  if (description.length > 2000) return fail("Keep the description under 2,000 characters.");
  const title = text(formData, "title");
  if (title.length > 160) return fail("Keep the title under 160 characters.");
  const p = text(formData, "priority");
  const priority = (SLA_PRIORITIES as readonly string[]).includes(p) ? (p as SlaPriority) : "medium";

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
export async function makeJob(requestId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ctx, supabase } = await requireAdmin();
  if (!isId(requestId)) return fail(TRY_AGAIN);
  const assignee = optionalId(formData, "assigned_to");
  if (assignee === undefined) return fail("Choose someone from the list.");
  const dueRaw = text(formData, "due_on");
  const due = dueRaw ? parseDisplayDate(dueRaw) : null;
  if (dueRaw && !due) return fail("Enter the due date as DD-MM-YYYY.");
  const instructions = text(formData, "instructions");
  if (instructions.length > 2000) return fail("Keep the instructions under 2,000 characters.");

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
  const why = typeof reason === "string" ? reason.trim() : "";
  if (!why) return fail("Say why the request is closed. The requester will see it.");
  if (why.length > 300) return fail("Keep the reason under 300 characters.");
  const { error } = await supabase.rpc("dismiss_request", { p_org: ctx.brand.id, p_request: requestId, p_reason: why });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return ok("Request closed. The requester has been told why.");
}

/** SLA hours per priority; new requests only. */
export async function saveSlaHours(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ctx, supabase } = await requireAdmin();
  const values: number[] = [];
  for (const [key, label] of [
    ["critical", "Critical"],
    ["high", "High"],
    ["medium", "Medium"],
    ["low", "Low"],
  ] as const) {
    const n = parseSlaHour(text(formData, key), label);
    if (typeof n !== "number") return fail(n.error);
    values.push(n);
  }
  const [critical, high, medium, low] = values;
  const { error } = await supabase.rpc("set_sla_hours", { p_org: ctx.brand.id, p_critical: critical, p_high: high, p_medium: medium, p_low: low });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return ok("SLA hours saved. They apply to new requests; existing ones keep their deadlines.");
}
