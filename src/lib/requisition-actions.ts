"use server";

import { refresh } from "next/cache";
import { requireModule } from "@/lib/auth";
import { parseDisplayDate } from "@/lib/dates";
import { plainDbError } from "@/lib/db-errors";
import { TRY_AGAIN, isId } from "@/lib/form-actions";
import { itemProblem, parseAmount, type ItemDraft, type UrgentBasis } from "@/lib/procurement";

// Requisitions and their approvals, from the desk and the phone. The
// database checks who may do what (only the requester edits, sends or
// withdraws; only the right person decides a step) and says why not.

export type RequisitionResult = { error: string | null; success: string | null; id?: string };

const fail = (error: string): RequisitionResult => ({ error, success: null });

export type RequisitionInput = {
  id: string | null;
  title: string;
  justification: string;
  /** DD-MM-YYYY, or blank. */
  neededBy: string;
  items: ItemDraft[];
  /** Urgent (FL10): why, and what happens if it isn't bought now. */
  urgent: boolean;
  urgentBasis: UrgentBasis | "";
  urgentImpact: string;
  /** Send it for approval straight after saving. */
  send: boolean;
};

/** Save a draft (or a sent-back one), and send it if asked. */
export async function saveRequisition(input: RequisitionInput): Promise<RequisitionResult> {
  const { ctx, supabase } = await requireModule("procurement");
  if (input.id !== null && !isId(input.id)) return fail(TRY_AGAIN);
  const title = String(input.title ?? "").trim();
  if (!title) return fail("Give it a short title.");
  if (title.length > 160) return fail("Keep the title under 160 characters.");
  const justification = String(input.justification ?? "").trim();
  if (justification.length > 2000) return fail("Keep the reason under 2,000 characters.");
  let neededBy: string | null = null;
  if (String(input.neededBy ?? "").trim()) {
    neededBy = parseDisplayDate(String(input.neededBy).trim());
    if (!neededBy) return fail("Enter the \"needed by\" date as DD-MM-YYYY.");
  }
  const items = Array.isArray(input.items) ? input.items.slice(0, 51) : [];
  if (items.length === 0) return fail("Add at least one item.");
  if (items.length > 50) return fail("Up to 50 items on one requisition.");
  for (const [i, item] of items.entries()) {
    const problem = itemProblem(item);
    if (problem) return fail(`Item ${i + 1}: ${problem}`);
  }
  const urgent = Boolean(input.urgent);
  const basis = input.urgentBasis === "critical_item" || input.urgentBasis === "dean_or_director" ? input.urgentBasis : null;
  const impact = String(input.urgentImpact ?? "").trim();
  if (urgent && !basis) return fail("Say why it is urgent: a critical item, or asked for by the Dean or Director.");
  if (urgent && !impact) return fail("Say what happens if it isn't bought now.");
  if (impact.length > 1000) return fail("Keep the impact under 1,000 characters.");

  const { data: id, error } = await supabase.rpc("save_requisition", {
    p_org: ctx.brand.id,
    p_id: input.id,
    p_title: title,
    p_justification: justification || null,
    p_needed_by: neededBy,
    p_items: items.map((i) => {
      const cost = parseAmount(i.estUnitCost);
      return {
        description: i.description.trim(),
        specs: i.specs.trim(),
        quantity: i.quantity.trim(),
        unit: i.unit.trim() || "nos",
        est_unit_cost: typeof cost === "number" ? String(cost) : "0",
      };
    }),
  });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  const flag = await supabase.rpc("set_requisition_urgency", {
    p_org: ctx.brand.id,
    p_id: id,
    p_urgent: urgent,
    p_basis: urgent ? basis : null,
    p_impact: urgent ? impact : null,
  });
  if (flag.error) return { error: `Saved, but: ${plainDbError(flag.error, TRY_AGAIN)}`, success: null, id };
  if (input.send) {
    const sent = await supabase.rpc("submit_requisition", { p_org: ctx.brand.id, p_id: id });
    if (sent.error) return { error: `Saved, but not sent: ${plainDbError(sent.error, TRY_AGAIN)}`, success: null, id };
    refresh();
    return {
      error: null,
      success: sent.data === "need_approved" ? "Sent. No approval was needed, so it is with procurement." : "Sent for approval. You'll be told at each step.",
      id,
    };
  }
  refresh();
  return { error: null, success: "Draft saved. Send it when it is ready.", id };
}

/** Send a saved draft for approval. */
export async function submitRequisition(id: string): Promise<RequisitionResult> {
  const { ctx, supabase } = await requireModule("procurement");
  if (!isId(id)) return fail(TRY_AGAIN);
  const { data, error } = await supabase.rpc("submit_requisition", { p_org: ctx.brand.id, p_id: id });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return { error: null, success: data === "need_approved" ? "Sent. No approval was needed, so it is with procurement." : "Sent for approval.", id };
}

/** Withdraw it (the requester). */
export async function withdrawRequisition(id: string, reason: string): Promise<RequisitionResult> {
  const { ctx, supabase } = await requireModule("procurement");
  if (!isId(id)) return fail(TRY_AGAIN);
  const why = String(reason ?? "").trim();
  if (why.length > 300) return fail("Keep the reason under 300 characters.");
  const { error } = await supabase.rpc("cancel_requisition", { p_org: ctx.brand.id, p_id: id, p_reason: why || null });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return { error: null, success: "Withdrawn.", id };
}

export type Decision = "approve" | "send_back" | "reject";

/** Approve, send back or reject the step waiting for me. */
export async function decideApproval(approvalId: string, decision: Decision, remarks: string): Promise<RequisitionResult> {
  const { ctx, supabase } = await requireModule("procurement");
  if (!isId(approvalId) || !["approve", "send_back", "reject"].includes(decision)) return fail(TRY_AGAIN);
  const note = String(remarks ?? "").trim();
  if (decision !== "approve" && !note) return fail("Say why, so they know what to change.");
  if (note.length > 1000) return fail("Keep the remarks under 1,000 characters.");
  const { data, error } = await supabase.rpc("decide_approval", { p_org: ctx.brand.id, p_approval: approvalId, p_decision: decision, p_remarks: note || null });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  const done =
    decision === "send_back"
      ? "Sent back with your note."
      : decision === "reject"
        ? "Rejected. The requester has been told why."
        : data === "need_approved"
          ? "Approved. It now goes to procurement."
          : data === "approved"
            ? "Approved. Every approval is in: the purchase order comes next."
            : "Approved. It moves to the next step.";
  return { error: null, success: done };
}
