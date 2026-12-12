"use server";

import { refresh } from "next/cache";
import { requireProcurementDesk } from "@/lib/auth";
import { parseDisplayDate } from "@/lib/dates";
import { plainDbError } from "@/lib/db-errors";
import { TRY_AGAIN, isId } from "@/lib/form-actions";
import { firstIssue } from "@/lib/schemas/common";
import { poChangeSchema, poSentSchema } from "@/lib/schemas/procurement-forms";
import { DELIVERY_METHODS, PAYMENT_MODES, VENDOR_UPDATE_KINDS, type VendorUpdateKind } from "@/lib/procurement";

// Purchase orders (owner's workflow, 24-11-2026), from the desk. The
// Procurement Manager generates and sends it to Accounts; Accounts approves
// it (or sends it back); then it goes to the vendor. The database checks the
// role and each step's order and says why not.

export type PoResult = { error: string | null; success: string | null; id?: string };
const fail = (error: string): PoResult => ({ error, success: null });

/** Generate the purchase order (a draft) from an approved requisition (the PM). */
export async function createPurchaseOrder(requisitionId: string): Promise<PoResult> {
  const { ctx, supabase } = await requireProcurementDesk();
  if (!isId(requisitionId)) return fail(TRY_AGAIN);
  const { data, error } = await supabase.rpc("create_purchase_order", { p_org: ctx.brand.id, p_requisition: requisitionId });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return { error: null, success: "Purchase order drafted from the selected quotation. Check it, then send it to Accounts.", id: data };
}

/** The PM sends the draft to Accounts to approve. */
export async function submitPurchaseOrder(id: string): Promise<PoResult> {
  const { ctx, supabase } = await requireProcurementDesk();
  if (!isId(id)) return fail(TRY_AGAIN);
  const { data, error } = await supabase.rpc("submit_purchase_order", { p_org: ctx.brand.id, p_po: id });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return {
    error: null,
    success: data === "approved" ? "No approval was needed: it can go to the vendor." : "Sent to Accounts to approve.",
  };
}

export type PoDecision = "approve" | "send_back";

/** Accounts approves the purchase order, or sends it back to the PM. */
export async function decidePurchaseOrder(approvalId: string, decision: PoDecision, remarks: string): Promise<PoResult> {
  const { ctx, supabase } = await requireProcurementDesk();
  if (!isId(approvalId) || (decision !== "approve" && decision !== "send_back")) return fail(TRY_AGAIN);
  const note = String(remarks ?? "").trim();
  if (decision === "send_back" && !note) return fail("Say what the Procurement Manager should change.");
  if (note.length > 1000) return fail("Keep the remarks under 1,000 characters.");
  const { error } = await supabase.rpc("decide_approval", { p_org: ctx.brand.id, p_approval: approvalId, p_decision: decision, p_remarks: note || null });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return { error: null, success: decision === "approve" ? "Approved. It can now go to the vendor." : "Sent back to the Procurement Manager with your note." };
}

export async function updatePurchaseOrder(input: { id: string; deliverBy: string; address: string; terms: string; notes: string }): Promise<PoResult> {
  const { ctx, supabase } = await requireProcurementDesk();
  if (!isId(input.id)) return fail(TRY_AGAIN);
  // The same rules as the form (src/lib/schemas/procurement-forms.ts).
  const parsed = poChangeSchema.safeParse({
    deliverBy: String(input.deliverBy ?? ""),
    address: String(input.address ?? ""),
    terms: String(input.terms ?? ""),
    notes: String(input.notes ?? ""),
  });
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const deliverBy = parsed.data.deliverBy.trim() ? parseDisplayDate(parsed.data.deliverBy.trim()) : null;
  const address = parsed.data.address.trim();
  const terms = parsed.data.terms.trim();
  const notes = parsed.data.notes.trim();
  const { error } = await supabase.rpc("update_purchase_order", {
    p_org: ctx.brand.id,
    p_po: input.id,
    p_deliver_by: deliverBy,
    p_address: address || null,
    p_terms: terms || null,
    p_notes: notes || null,
  });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return { error: null, success: "Purchase order saved." };
}

/** Record that it was sent to the vendor (after Accounts approved it). */
export async function issuePurchaseOrder(id: string, sentTo: string): Promise<PoResult> {
  const { ctx, supabase } = await requireProcurementDesk();
  if (!isId(id)) return fail(TRY_AGAIN);
  const parsed = poSentSchema.safeParse({ sentTo: String(sentTo ?? "") });
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const to = parsed.data.sentTo.trim();
  const { error } = await supabase.rpc("issue_purchase_order", { p_org: ctx.brand.id, p_po: id, p_sent_to: to });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return { error: null, success: "Sent to the vendor. The requester and the PO copy recipients have been told." };
}

export async function recordAcknowledgement(id: string, on: string, ref: string): Promise<PoResult> {
  const { ctx, supabase } = await requireProcurementDesk();
  if (!isId(id)) return fail(TRY_AGAIN);
  const date = parseDisplayDate(String(on ?? "").trim());
  if (!date) return fail("Enter the date as DD-MM-YYYY.");
  const r = String(ref ?? "").trim();
  if (r.length > 120) return fail("Keep the reference under 120 characters.");
  const { error } = await supabase.rpc("record_po_acknowledgement", { p_org: ctx.brand.id, p_po: id, p_on: date, p_ref: r || null });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return { error: null, success: "Acknowledgement recorded." };
}

export async function cancelPurchaseOrder(id: string, reason: string): Promise<PoResult> {
  const { ctx, supabase } = await requireProcurementDesk();
  if (!isId(id)) return fail(TRY_AGAIN);
  const why = String(reason ?? "").trim();
  if (!why) return fail("Say why it is cancelled.");
  if (why.length > 300) return fail("Keep the reason under 300 characters.");
  const { error } = await supabase.rpc("cancel_purchase_order", { p_org: ctx.brand.id, p_po: id, p_reason: why });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return { error: null, success: "Cancelled. The requisition is approved again: generate a new purchase order when ready." };
}

/** What the vendor said, between the PO going out and the goods (or work)
 *  arriving (owner, 28-11-2026). A new date becomes the expected date. */
export async function addVendorUpdate(input: { poId: string; kind: VendorUpdateKind; note: string; newDate: string; ref: string }): Promise<PoResult> {
  const { ctx, supabase } = await requireProcurementDesk();
  if (!isId(input.poId) || !VENDOR_UPDATE_KINDS.includes(input.kind)) return fail(TRY_AGAIN);
  const note = String(input.note ?? "").trim();
  if (note.length > 1000) return fail("Keep the note under 1,000 characters.");
  const ref = String(input.ref ?? "").trim();
  if (ref.length > 120) return fail("Keep the reference under 120 characters.");
  let date: string | null = null;
  if (String(input.newDate ?? "").trim()) {
    date = parseDisplayDate(String(input.newDate).trim());
    if (!date) return fail("Enter the date as DD-MM-YYYY.");
  }
  const { error } = await supabase.rpc("add_vendor_update", {
    p_org: ctx.brand.id,
    p_po: input.poId,
    p_kind: input.kind,
    p_note: note || null,
    p_new_date: date,
    p_ref: ref || null,
  });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return { error: null, success: "Update recorded." };
}

/** The PO's delivery and payment terms, payment mode, delivery method and
 *  checklist (owner, 28-11-2026). The Procurement Manager, on a draft. */
export async function updatePoTerms(input: {
  poId: string;
  deliveryTerms: string;
  /** Anything about payment beyond the schedule (the terms themselves are
   *  written from the schedule, owner 10-12-2026). */
  paymentNotes: string;
  paymentMode: string;
  deliveryMethod: string;
  checklist: { heading: string; label: string }[];
}): Promise<PoResult> {
  const { ctx, supabase } = await requireProcurementDesk();
  if (!isId(input.poId)) return fail(TRY_AGAIN);
  const mode = (PAYMENT_MODES as readonly string[]).includes(input.paymentMode) ? input.paymentMode : null;
  const method = (DELIVERY_METHODS as readonly string[]).includes(input.deliveryMethod) ? input.deliveryMethod : null;
  const delivery = String(input.deliveryTerms ?? "").trim();
  const notes = String(input.paymentNotes ?? "").trim();
  if (delivery.length > 4000) return fail("Keep the delivery terms under 4,000 characters.");
  if (notes.length > 2000) return fail("Keep the other payment notes under 2,000 characters.");
  const checklist = (Array.isArray(input.checklist) ? input.checklist : [])
    .filter((c) => ["delivery", "invoice", "service"].includes(c.heading) && String(c.label ?? "").trim())
    .slice(0, 30)
    .map((c) => ({ heading: c.heading, label: String(c.label).trim().slice(0, 120) }));
  const args = {
    p_org: ctx.brand.id,
    p_po: input.poId,
    p_delivery_terms: delivery || null,
    // A draft's old payment-terms text is cleared: the schedule writes them.
    p_payment_terms: null,
    p_payment_mode: mode,
    p_delivery_method: method,
    p_checklist: checklist,
  };
  let { error } = await supabase.rpc("update_po_terms", { ...args, p_payment_notes: notes || null });
  // Before the 10-12-2026 migration the function has no notes: save the rest.
  if (error?.code === "PGRST202") ({ error } = await supabase.rpc("update_po_terms", args));
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return { error: null, success: "Terms saved." };
}
