"use server";

import { refresh } from "next/cache";
import { requireProcurementDesk } from "@/lib/auth";
import { parseDisplayDate } from "@/lib/dates";
import { plainDbError } from "@/lib/db-errors";
import { TRY_AGAIN, isId } from "@/lib/form-actions";
import type { Json } from "@/lib/supabase/database.types";

// Goods received and issued (owner's workflow, 24-11-2026), on the desk. The
// Procurement Executive (or Manager) checks the delivery against the PO,
// records shortages and rejections, signs it off (accepted items go into the
// store's stock), then issues the goods to the requester. The database checks
// each role and step.

export type ReceiptResult = { error: string | null; success: string | null; id?: string };
const fail = (error: string): ReceiptResult => ({ error, success: null });

export type ReceiptLineInput = {
  poItemId: string;
  received: string;
  accepted: string;
  rejected: string;
  /** Required when anything is rejected: why. */
  condition: string;
  isEquipment: boolean;
  /** DD-MM-YYYY, or blank. */
  warrantyUntil: string;
  /** The store item it goes into, or a new one made at sign-off. */
  spareId: string | null;
  newItem: { name: string; subCategoryId: string } | null;
};

const qty = (s: string) => String(s ?? "").trim() || "0";

export async function saveReceipt(input: {
  id: string | null;
  poId: string;
  receivedOn: string;
  deliveryNoteNo: string;
  notes: string;
  lines: ReceiptLineInput[];
}): Promise<ReceiptResult> {
  const { ctx, supabase } = await requireProcurementDesk();
  if ((input.id !== null && !isId(input.id)) || !isId(input.poId)) return fail(TRY_AGAIN);
  const on = parseDisplayDate(String(input.receivedOn ?? "").trim());
  if (!on) return fail("Enter the date the goods arrived as DD-MM-YYYY.");
  const lines: Json[] = [];
  for (const [i, l] of (Array.isArray(input.lines) ? input.lines : []).entries()) {
    if (!isId(l.poItemId)) return fail(TRY_AGAIN);
    let warranty: string | null = null;
    if (String(l.warrantyUntil ?? "").trim()) {
      warranty = parseDisplayDate(String(l.warrantyUntil).trim());
      if (!warranty) return fail(`Line ${i + 1}: enter the warranty date as DD-MM-YYYY.`);
    }
    if (String(l.condition ?? "").length > 500) return fail(`Line ${i + 1}: keep the condition under 500 characters.`);
    if (l.spareId !== null && !isId(l.spareId)) return fail(TRY_AGAIN);
    if (l.newItem && (!isId(l.newItem.subCategoryId) || String(l.newItem.name ?? "").trim().length > 120)) {
      return fail(`Line ${i + 1}: choose the sub-category, and keep the name under 120 characters.`);
    }
    lines.push({
      po_item_id: l.poItemId,
      received: qty(l.received),
      accepted: qty(l.accepted),
      rejected: qty(l.rejected),
      condition: String(l.condition ?? "").trim(),
      is_equipment: Boolean(l.isEquipment),
      warranty_until: warranty,
      spare_id: l.spareId,
      new_item: l.newItem ? { name: String(l.newItem.name ?? "").trim(), sub_category_id: l.newItem.subCategoryId } : null,
    });
  }
  const { data, error } = await supabase.rpc("save_goods_receipt", {
    p_org: ctx.brand.id,
    p_id: input.id,
    p_po: input.poId,
    p_received_on: on,
    p_delivery_note_no: String(input.deliveryNoteNo ?? "").trim(),
    p_notes: String(input.notes ?? "").trim() || null,
    p_lines: lines,
  });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return { error: null, success: input.id ? "Receipt saved." : "Receipt recorded. Sign it off to add the accepted items to stock.", id: data };
}

export async function signOffReceipt(id: string): Promise<ReceiptResult> {
  const { ctx, supabase } = await requireProcurementDesk();
  if (!isId(id)) return fail(TRY_AGAIN);
  const { data, error } = await supabase.rpc("sign_off_goods_receipt", { p_org: ctx.brand.id, p_id: id });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return {
    error: null,
    success:
      data === "received"
        ? "Signed off and added to stock. Everything ordered has arrived: issue it to the requester."
        : data === "closed"
          ? "Signed off. Nothing is left to issue: the order is closed."
          : "Signed off and added to stock. The rest of the order is still due.",
  };
}

export async function cancelReceipt(id: string, reason: string): Promise<ReceiptResult> {
  const { ctx, supabase } = await requireProcurementDesk();
  if (!isId(id)) return fail(TRY_AGAIN);
  const why = String(reason ?? "").trim();
  if (!why) return fail("Say why it is cancelled.");
  const { error } = await supabase.rpc("cancel_goods_receipt", { p_org: ctx.brand.id, p_id: id, p_reason: why.slice(0, 300) });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return { error: null, success: "Receipt cancelled." };
}

/** Issue received goods to the requester, out of stock, against the requisition. */
export async function issueToRequester(
  requisitionId: string,
  lines: { requisitionItemId: string; quantity: string }[],
  note: string,
): Promise<ReceiptResult> {
  const { ctx, supabase } = await requireProcurementDesk();
  if (!isId(requisitionId)) return fail(TRY_AGAIN);
  const out: { requisition_item_id: string; quantity: string }[] = [];
  for (const l of Array.isArray(lines) ? lines : []) {
    if (!isId(l.requisitionItemId)) return fail(TRY_AGAIN);
    const q = String(l.quantity ?? "").trim() || "0";
    if (!/^\d{1,6}$/.test(q)) return fail("Enter how many, as whole numbers.");
    if (q !== "0") out.push({ requisition_item_id: l.requisitionItemId, quantity: q });
  }
  if (out.length === 0) return fail("Enter how many you are giving on at least one line.");
  const why = String(note ?? "").trim();
  if (why.length > 500) return fail("Keep the note under 500 characters.");
  const { data, error } = await supabase.rpc("issue_to_requester", { p_org: ctx.brand.id, p_req: requisitionId, p_lines: out, p_note: why || null });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return {
    error: null,
    success: data === "completed" ? "Issued. Everything has been given: the request is completed." : "Issued. The requester has been told it is ready to collect.",
  };
}
