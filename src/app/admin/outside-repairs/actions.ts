"use server";

import { refresh } from "next/cache";
import { requireAdminModule } from "@/lib/auth";
import { parseDisplayDate } from "@/lib/dates";
import { plainDbError } from "@/lib/db-errors";
import { firstIssue } from "@/lib/schemas/common";
import { editRepairSchema, returnRepairSchema, sendRepairSchema, type EditRepairValues, type ReturnRepairValues, type SendRepairValues } from "@/lib/schemas/repair";
import { TRY_AGAIN, fail, isId, ok, type ActionState } from "@/lib/form-actions";
import type { RepairOutcome, RepairScope, RepairSentBy } from "@/lib/outside-repairs";

// Outside repairs from the desk (Admins, Outside repairs module). The
// database numbers them, takes the asset from the job, checks the job is an
// open maintenance job and the dates make sense, tells the other Admins,
// and keeps a returned repair as it is.

export type { ActionState };

const GONE = "This repair was changed or is already back. Refresh the page.";

const money = (v: string): number | null => (v.trim() ? Number(v.replace(/,/g, "").trim()) : null);

export async function sendForRepair(input: SendRepairValues): Promise<ActionState> {
  const { ctx, supabase } = await requireAdminModule("outside_repairs");
  // The same rules as the dialog (src/lib/schemas/repair.ts).
  const checked = sendRepairSchema.safeParse(input);
  if (!checked.success) return fail(firstIssue(checked.error));
  const v = checked.data;
  if (!isId(v.workOrderId) || !isId(v.vendorId)) return fail("Choose from the lists.");
  const jobId = v.workOrderId;
  const vendorId = v.vendorId;
  const scope: RepairScope = v.scope;
  const sentBy: RepairSentBy = v.sentBy;
  const component = v.componentName.trim();
  const fault = v.fault.trim();
  const sentOn = parseDisplayDate(v.sentOn.trim())!;
  const backOn = parseDisplayDate(v.expectedBackOn.trim())!;
  const r = { dispatch: v.dispatchRef.trim(), vendor: v.vendorRef.trim() };
  const estimate = money(v.estimatedCost);

  const { data, error } = await supabase
    .from("outside_repairs")
    .insert({
      organization_id: ctx.brand.id,
      work_order_id: jobId,
      scope,
      component_name: scope === "component" ? component : null,
      fault: fault || null,
      sent_by: sentBy,
      vendor_id: vendorId,
      sent_on: sentOn,
      expected_back_on: backOn,
      dispatch_ref: r.dispatch || null,
      vendor_ref: r.vendor || null,
      estimated_cost: estimate,
    })
    .select("code")
    .single();
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return ok(`${data.code} recorded. The job can't be completed until it's back.`);
}

/** Change the expected date or the reference numbers while it's out. */
export async function updateRepair(id: string, input: EditRepairValues): Promise<ActionState> {
  const { ctx, supabase } = await requireAdminModule("outside_repairs");
  if (!isId(id)) return fail(TRY_AGAIN);
  // The same rules as the dialog (src/lib/schemas/repair.ts).
  const checked = editRepairSchema.safeParse(input);
  if (!checked.success) return fail(firstIssue(checked.error));
  const backOn = parseDisplayDate(checked.data.expectedBackOn.trim())!;
  const r = { dispatch: checked.data.dispatchRef.trim(), vendor: checked.data.vendorRef.trim() };
  const estimate = money(checked.data.estimatedCost);
  const { data, error } = await supabase
    .from("outside_repairs")
    .update({ expected_back_on: backOn, dispatch_ref: r.dispatch || null, vendor_ref: r.vendor || null, estimated_cost: estimate })
    .eq("id", id)
    .eq("organization_id", ctx.brand.id)
    .eq("status", "out")
    .select("code");
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  if (!data?.length) return fail(GONE);
  refresh();
  return ok(`${data[0].code} saved.`);
}

/** It came back: date, outcome, actual cost and remarks. Final. */
export async function recordReturn(id: string, input: ReturnRepairValues): Promise<ActionState> {
  const { ctx, supabase } = await requireAdminModule("outside_repairs");
  if (!isId(id)) return fail(TRY_AGAIN);
  // The same rules as the dialog (src/lib/schemas/repair.ts).
  const checked = returnRepairSchema.safeParse(input);
  if (!checked.success) return fail(firstIssue(checked.error));
  const returnedOn = parseDisplayDate(checked.data.returnedOn.trim())!;
  const outcome = checked.data.outcome as RepairOutcome;
  const actual = money(checked.data.actualCost);
  const remarks = checked.data.returnRemarks.trim();
  const vendorRef = checked.data.vendorRef.trim();

  const { data, error } = await supabase
    .from("outside_repairs")
    .update({
      status: "returned",
      returned_on: returnedOn,
      outcome,
      actual_cost: actual,
      return_remarks: remarks || null,
      ...(vendorRef ? { vendor_ref: vendorRef } : {}),
    })
    .eq("id", id)
    .eq("organization_id", ctx.brand.id)
    .eq("status", "out")
    .select("code");
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  if (!data?.length) return fail(GONE);
  refresh();
  return ok(
    outcome === "not_repairable"
      ? `${data[0].code} is back, not repairable. Decide on the asset in its job.`
      : `${data[0].code} is back. The job can be completed now if nothing else is out.`,
  );
}
