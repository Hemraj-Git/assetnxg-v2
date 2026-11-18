"use server";

import { refresh } from "next/cache";
import { requireAdminModule } from "@/lib/auth";
import { parseDisplayDate } from "@/lib/dates";
import { plainDbError } from "@/lib/db-errors";
import { TRY_AGAIN, fail, isId, ok, optionalId, optionalNumber, text, type ActionState } from "@/lib/form-actions";
import type { RepairOutcome, RepairScope, RepairSentBy } from "@/lib/outside-repairs";

// Outside repairs from the desk (Admins, Outside repairs module). The
// database numbers them, takes the asset from the job, checks the job is an
// open maintenance job and the dates make sense, tells the other Admins,
// and keeps a returned repair as it is.

export type { ActionState };

const GONE = "This repair was changed or is already back. Refresh the page.";
const SCOPES: RepairScope[] = ["component", "complete_asset"];
const SENT_BY: RepairSentBy[] = ["technician", "vendor"];
const OUTCOMES: RepairOutcome[] = ["repaired", "replaced", "not_repairable"];

function refs(formData: FormData): { dispatch: string; vendor: string } | string {
  const dispatch = text(formData, "dispatch_ref");
  const vendor = text(formData, "vendor_ref");
  if (dispatch.length > 60 || vendor.length > 60) return "Keep reference numbers under 60 characters.";
  return { dispatch, vendor };
}

function cost(formData: FormData, name: string): number | null | string {
  const value = optionalNumber(formData, name);
  if (value === undefined) return "Enter the cost as a number, like 3200 or 3200.50.";
  if (value !== null && value > 999_999_999_999) return "That cost is too large.";
  return value;
}

export async function sendForRepair(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ctx, supabase } = await requireAdminModule("outside_repairs");
  const jobId = optionalId(formData, "work_order_id");
  const vendorId = optionalId(formData, "vendor_id");
  if (jobId === undefined || vendorId === undefined) return fail("Choose from the lists.");
  if (!jobId) return fail("Choose the job it is sent from.");
  const scope = text(formData, "scope") as RepairScope;
  const sentBy = text(formData, "sent_by") as RepairSentBy;
  if (!SCOPES.includes(scope) || !SENT_BY.includes(sentBy)) return fail(TRY_AGAIN);
  const component = text(formData, "component_name");
  if (scope === "component" && !component) return fail("Name the part that was sent.");
  if (component.length > 120) return fail("Keep the part's name under 120 characters.");
  const fault = text(formData, "fault");
  if (fault.length > 1000) return fail("Keep the fault under 1,000 characters.");
  if (!vendorId) return fail("Choose the vendor it went to.");
  const sentOn = parseDisplayDate(text(formData, "sent_on"));
  if (!sentOn) return fail("Enter the sent date as DD-MM-YYYY.");
  const backOn = parseDisplayDate(text(formData, "expected_back_on"));
  if (!backOn) return fail("Enter the expected return date as DD-MM-YYYY.");
  if (backOn < sentOn) return fail("It can't be expected back before it was sent.");
  const r = refs(formData);
  if (typeof r === "string") return fail(r);
  const estimate = cost(formData, "estimated_cost");
  if (typeof estimate === "string") return fail(estimate);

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
export async function updateRepair(id: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ctx, supabase } = await requireAdminModule("outside_repairs");
  if (!isId(id)) return fail(TRY_AGAIN);
  const backOn = parseDisplayDate(text(formData, "expected_back_on"));
  if (!backOn) return fail("Enter the expected return date as DD-MM-YYYY.");
  const r = refs(formData);
  if (typeof r === "string") return fail(r);
  const estimate = cost(formData, "estimated_cost");
  if (typeof estimate === "string") return fail(estimate);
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
export async function recordReturn(id: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ctx, supabase } = await requireAdminModule("outside_repairs");
  if (!isId(id)) return fail(TRY_AGAIN);
  const returnedOn = parseDisplayDate(text(formData, "returned_on"));
  if (!returnedOn) return fail("Enter the date it came back as DD-MM-YYYY.");
  const outcome = text(formData, "outcome") as RepairOutcome;
  if (!OUTCOMES.includes(outcome)) return fail("Choose the outcome.");
  const actual = cost(formData, "actual_cost");
  if (typeof actual === "string") return fail(actual);
  const remarks = text(formData, "return_remarks");
  if (remarks.length > 1000) return fail("Keep the remarks under 1,000 characters.");
  const vendorRef = text(formData, "vendor_ref");
  if (vendorRef.length > 60) return fail("Keep reference numbers under 60 characters.");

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
