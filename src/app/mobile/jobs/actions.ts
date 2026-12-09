"use server";

import { refresh } from "next/cache";
import { requireMember } from "@/lib/auth";
import { parseDisplayDate } from "@/lib/dates";
import { plainDbError } from "@/lib/db-errors";
import { isEvidencePath } from "@/lib/evidence";
import { TRY_AGAIN, fail, isId, ok, type ActionState } from "@/lib/form-actions";

// Working a job from the phone. Everything goes through the database's own
// checks: field_save_job (only the person assigned, only the fields the phone
// records, every closing rule), field_add_vendor (technicians), and the
// outside_repairs rules (the job's technician; their own photos only).

export type JobPatch = Record<string, unknown>;

/** Save the job. The screen also calls this on its own as the work is done
 *  (`refreshPage` false once the job is already in progress, so typing
 *  doesn't reload the page). */
export async function saveJob(id: string, patch: JobPatch, complete: boolean, refreshPage = true): Promise<ActionState & { code?: string | null }> {
  const { ctx, supabase } = await requireMember();
  if (!isId(id) || typeof patch !== "object" || patch === null) return fail(TRY_AGAIN);
  const { data, error } = await supabase.rpc("field_save_job", { p_org: ctx.brand.id, p_job: id, p_patch: patch as never, p_complete: complete });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  if (refreshPage || complete) refresh();
  return { ...ok(complete ? `${data ?? "The job"} completed.` : `${data ?? "The job"} saved as in progress.`), code: data };
}

export async function addFieldVendor(name: string, phone: string, contact: string): Promise<{ id: string | null; error: string | null }> {
  const { ctx, supabase } = await requireMember();
  const { data, error } = await supabase.rpc("field_add_vendor", { p_org: ctx.brand.id, p_name: name, p_phone: phone, p_contact: contact || undefined });
  if (error || !data) return { id: null, error: plainDbError(error ?? { message: "" }, TRY_AGAIN, error?.message) };
  refresh();
  return { id: data, error: null };
}

const amount = (v: string): number | null | undefined => {
  const t = v.replace(/,/g, "").trim();
  if (!t) return null;
  return /^\d+(\.\d{1,2})?$/.test(t) ? Number(t) : undefined;
};

/** Send a part or the whole asset to a workshop, from the job. */
export async function sendOutFromJob(
  jobId: string,
  input: { scope: string; component: string; fault: string; sentBy: string; vendorId: string; sentOn: string; backOn: string; dispatchRef: string; estimate: string; photo: string },
): Promise<ActionState> {
  const { ctx, supabase } = await requireMember();
  if (!isId(jobId) || !isId(input.vendorId)) return fail("Choose the vendor it went to.");
  if (input.scope !== "component" && input.scope !== "complete_asset") return fail(TRY_AGAIN);
  if (input.scope === "component" && !input.component.trim()) return fail("Name the part that was sent.");
  const sentOn = parseDisplayDate(input.sentOn);
  const backOn = parseDisplayDate(input.backOn);
  if (!sentOn || !backOn) return fail("Enter the dates as DD-MM-YYYY.");
  const estimate = amount(input.estimate);
  if (estimate === undefined) return fail("Enter the estimate as a number.");
  if (input.photo && !isEvidencePath(input.photo, ctx.brand.id)) return fail("Take the photo again.");
  const { data, error } = await supabase
    .from("outside_repairs")
    .insert({
      organization_id: ctx.brand.id,
      work_order_id: jobId,
      scope: input.scope,
      component_name: input.scope === "component" ? input.component.trim().slice(0, 120) : null,
      fault: input.fault.trim().slice(0, 1000) || null,
      sent_by: input.sentBy === "vendor" ? "vendor" : "technician",
      vendor_id: input.vendorId,
      sent_on: sentOn,
      expected_back_on: backOn,
      dispatch_ref: input.dispatchRef.trim().slice(0, 60) || null,
      estimated_cost: estimate,
      dispatch_photo: input.photo || null,
    })
    .select("code")
    .single();
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return ok(`${data.code} recorded as sent for outside repair.`);
}

/** It came back (or a new expected date). */
export async function updateRepairFromJob(
  repairId: string,
  input: { kind: "return"; returnedOn: string; outcome: string; actual: string; remarks: string; photo: string } | { kind: "etd"; backOn: string },
): Promise<ActionState> {
  const { ctx, supabase } = await requireMember();
  if (!isId(repairId)) return fail(TRY_AGAIN);
  if (input.kind === "etd") {
    const backOn = parseDisplayDate(input.backOn);
    if (!backOn) return fail("Enter the date as DD-MM-YYYY.");
    const { data, error } = await supabase.from("outside_repairs").update({ expected_back_on: backOn }).eq("id", repairId).eq("status", "out").select("code");
    if (error) return fail(plainDbError(error, TRY_AGAIN));
    if (!data?.length) return fail("This repair is already back. Refresh.");
    refresh();
    return ok("Expected date changed.");
  }
  const returnedOn = parseDisplayDate(input.returnedOn);
  if (!returnedOn) return fail("Enter the date it came back as DD-MM-YYYY.");
  if (!["repaired", "replaced", "not_repairable"].includes(input.outcome)) return fail("Choose the outcome.");
  const actual = amount(input.actual);
  if (actual === undefined) return fail("Enter the cost as a number.");
  if (input.photo && !isEvidencePath(input.photo, ctx.brand.id)) return fail("Take the photo again.");
  const { data, error } = await supabase
    .from("outside_repairs")
    .update({
      status: "returned",
      returned_on: returnedOn,
      outcome: input.outcome as "repaired" | "replaced" | "not_repairable",
      actual_cost: actual,
      return_remarks: input.remarks.trim().slice(0, 1000) || null,
      return_photo: input.photo || null,
    })
    .eq("id", repairId)
    .eq("status", "out")
    .select("code");
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  if (!data?.length) return fail("This repair is already back. Refresh.");
  refresh();
  return ok(`${data[0].code} marked as back.`);
}
