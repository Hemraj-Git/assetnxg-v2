"use server";

import { refresh } from "next/cache";
import { requireProcurementDesk } from "@/lib/auth";
import { parseDisplayDate } from "@/lib/dates";
import { plainDbError } from "@/lib/db-errors";
import { TRY_AGAIN, isId } from "@/lib/form-actions";
import type { Json } from "@/lib/supabase/database.types";

// Goods received, added to the inventory and issued (owner's workflow,
// 24-11 and 27-11-2026), on the desk. The Procurement Executive (or Manager)
// records the delivery against the PO (with photos), marks it received,
// adds the accepted goods to the inventory under a category and
// sub-category, then issues them to the requester. The database checks each
// role and step, and records each step on the requisition.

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
    lines.push({
      po_item_id: l.poItemId,
      received: qty(l.received),
      accepted: qty(l.accepted),
      rejected: qty(l.rejected),
      condition: String(l.condition ?? "").trim(),
      is_equipment: Boolean(l.isEquipment),
      warranty_until: warranty,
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
  return {
    error: null,
    success: input.id ? "Receipt saved." : "Delivery recorded. Add photos of the goods if you have them, then mark it received.",
    id: data,
  };
}

/** Mark a recorded delivery as received (the PO's quantities). Nothing goes
 *  into the inventory yet: that is the next step. */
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
        ? "Marked received: everything ordered has arrived. Now add the goods to the inventory."
        : "Marked received. Now add the goods to the inventory; the rest of the order is still due.",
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

export type InventoryLineInput = {
  receiptItemId: string;
  /** An existing inventory item, or a new one in a sub-category. */
  spareId: string | null;
  newItem: { name: string; subCategoryId: string } | null;
};

/** Add the accepted goods of a received delivery to the inventory. */
export async function addReceiptToInventory(receiptId: string, lines: InventoryLineInput[]): Promise<ReceiptResult> {
  const { ctx, supabase } = await requireProcurementDesk();
  if (!isId(receiptId)) return fail(TRY_AGAIN);
  const out: Json[] = [];
  for (const [i, l] of (Array.isArray(lines) ? lines : []).entries()) {
    if (!isId(l.receiptItemId)) return fail(TRY_AGAIN);
    if (l.spareId) {
      if (!isId(l.spareId)) return fail(TRY_AGAIN);
      out.push({ receipt_item_id: l.receiptItemId, spare_id: l.spareId });
    } else if (l.newItem) {
      if (!isId(l.newItem.subCategoryId)) return fail(`Line ${i + 1}: choose the category and sub-category.`);
      const name = String(l.newItem.name ?? "").trim();
      if (!name) return fail(`Line ${i + 1}: enter the item's name in the inventory.`);
      if (name.length > 120) return fail(`Line ${i + 1}: keep the name under 120 characters.`);
      out.push({ receipt_item_id: l.receiptItemId, new_item: { name, sub_category_id: l.newItem.subCategoryId } });
    } else {
      return fail(`Line ${i + 1}: choose the inventory item, or add a new one.`);
    }
  }
  if (out.length === 0) return fail("Choose where each item goes in the inventory.");
  const { data, error } = await supabase.rpc("add_receipt_to_inventory", { p_org: ctx.brand.id, p_receipt: receiptId, p_lines: out });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return { error: null, success: data === 1 ? "Added to the inventory. It can be issued to the requester now." : `${data} items added to the inventory. They can be issued now.` };
}

export type ListAddResult = { error: string | null; id: string | null; name: string };

/** A new category, from the "Add to inventory" dialog. */
export async function addInventoryCategory(name: string): Promise<ListAddResult> {
  const { ctx, supabase } = await requireProcurementDesk();
  const n = String(name ?? "").trim().replace(/\s+/g, " ");
  if (!n) return { error: "Enter the category's name.", id: null, name: n };
  if (n.length > 60) return { error: "Keep the category's name under 60 characters.", id: null, name: n };
  const { data, error } = await supabase.rpc("procurement_add_category", { p_org: ctx.brand.id, p_name: n });
  if (error) return { error: plainDbError(error, TRY_AGAIN, `${n} is already a category. Choose it from the list.`), id: null, name: n };
  return { error: null, id: data, name: n };
}

/** A new sub-category in a category, from the "Add to inventory" dialog. */
export async function addInventorySubCategory(categoryId: string, name: string): Promise<ListAddResult> {
  const { ctx, supabase } = await requireProcurementDesk();
  const n = String(name ?? "").trim().replace(/\s+/g, " ");
  if (!isId(categoryId)) return { error: "Choose the category first.", id: null, name: n };
  if (!n) return { error: "Enter the sub-category's name.", id: null, name: n };
  if (n.length > 60) return { error: "Keep the sub-category's name under 60 characters.", id: null, name: n };
  const { data, error } = await supabase.rpc("procurement_add_sub_category", { p_org: ctx.brand.id, p_category: categoryId, p_name: n });
  if (error) return { error: plainDbError(error, TRY_AGAIN, `${n} is already in this category. Choose it from the list.`), id: null, name: n };
  return { error: null, id: data, name: n };
}

/** Issue goods to the requester, out of the inventory, against the requisition. */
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
