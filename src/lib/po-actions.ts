"use server";

import { refresh } from "next/cache";
import { requireProcurementDesk } from "@/lib/auth";
import { parseDisplayDate } from "@/lib/dates";
import { plainDbError } from "@/lib/db-errors";
import { TRY_AGAIN, isId } from "@/lib/form-actions";

// Purchase orders (06 §B 5.7), from the desk. The database checks the role
// and each step's order and says why not.

export type PoResult = { error: string | null; success: string | null; id?: string };
const fail = (error: string): PoResult => ({ error, success: null });

/** Raise the purchase order (a draft) from an approved requisition. */
export async function createPurchaseOrder(requisitionId: string): Promise<PoResult> {
  const { ctx, supabase } = await requireProcurementDesk();
  if (!isId(requisitionId)) return fail(TRY_AGAIN);
  const { data, error } = await supabase.rpc("create_purchase_order", { p_org: ctx.brand.id, p_requisition: requisitionId });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return { error: null, success: "Purchase order drafted from the chosen quotation. Check it, then issue it.", id: data };
}

export async function updatePurchaseOrder(input: { id: string; deliverBy: string; address: string; terms: string; notes: string }): Promise<PoResult> {
  const { ctx, supabase } = await requireProcurementDesk();
  if (!isId(input.id)) return fail(TRY_AGAIN);
  let deliverBy: string | null = null;
  if (String(input.deliverBy ?? "").trim()) {
    deliverBy = parseDisplayDate(String(input.deliverBy).trim());
    if (!deliverBy) return fail("Enter the delivery date as DD-MM-YYYY.");
  }
  const address = String(input.address ?? "").trim();
  const terms = String(input.terms ?? "").trim();
  const notes = String(input.notes ?? "").trim();
  if (address.length > 500) return fail("Keep the address under 500 characters.");
  if (terms.length > 5000) return fail("Keep the terms under 5,000 characters.");
  if (notes.length > 2000) return fail("Keep the notes under 2,000 characters.");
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

/** Record that it was issued (sent to the vendor). */
export async function issuePurchaseOrder(id: string, sentTo: string): Promise<PoResult> {
  const { ctx, supabase } = await requireProcurementDesk();
  if (!isId(id)) return fail(TRY_AGAIN);
  const to = String(sentTo ?? "").trim();
  if (!to) return fail("Say who it was sent to, e.g. the vendor's email.");
  if (to.length > 300) return fail("Keep it under 300 characters.");
  const { error } = await supabase.rpc("issue_purchase_order", { p_org: ctx.brand.id, p_po: id, p_sent_to: to });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return { error: null, success: "Issued. The requester and the PO copy recipients have been told." };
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
  return { error: null, success: "Cancelled. The requisition is approved again: change the quotation or raise a new purchase order." };
}
