"use server";

import { refresh } from "next/cache";
import { requireProcurementDesk, requireInventory } from "@/lib/auth";
import { parseDisplayDate } from "@/lib/dates";
import { plainDbError } from "@/lib/db-errors";
import { parseSpecInputs } from "@/lib/assets";
import { type AssetField, parseAssetFields, storedAssetFields } from "@/lib/categories";
import { type ActionState, TRY_AGAIN, isId } from "@/lib/form-actions";
import type { Json } from "@/lib/supabase/database.types";

// Goods received, added to the inventory and issued (owner's workflow,
// 24-11 and 27-11-2026), on the desk. The Procurement Executive (or Manager)
// records the delivery against the PO (with photos), marks it received,
// adds the accepted goods to the inventory under a category and
// sub-category, then issues them to the requester. The database checks each
// role and step, and records each step on the requisition.

export type ReceiptResult = { error: string | null; success: string | null; id?: string };
const fail = (error: string) => ({ error, success: null });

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
  /** A new item: its name, sub-category and the sub-category's extra
   *  fields as typed (dates DD-MM-YYYY), keyed by field key. */
  newItem: { name: string; subCategoryId: string; spec: Record<string, string> } | null;
};

/** Add the accepted goods of a received delivery to the inventory. Items
 *  left out stay waiting for later. */
export async function addReceiptToInventory(receiptId: string, lines: InventoryLineInput[]): Promise<ReceiptResult> {
  const { ctx, supabase } = await requireProcurementDesk();
  if (!isId(receiptId)) return fail(TRY_AGAIN);
  const list = Array.isArray(lines) ? lines : [];
  const subIds = [...new Set(list.flatMap((l) => (l.newItem && isId(l.newItem.subCategoryId) ? [l.newItem.subCategoryId] : [])))];
  // The extra fields are read from the database, not trusted from the page.
  const fieldsBySub = new Map<string, AssetField[]>();
  if (subIds.length) {
    const { data } = await supabase.from("sub_categories").select("id, asset_fields").in("id", subIds);
    for (const r of data ?? []) fieldsBySub.set(r.id, storedAssetFields(r.asset_fields));
  }
  const out: Json[] = [];
  for (const [i, l] of list.entries()) {
    if (!isId(l.receiptItemId)) return fail(TRY_AGAIN);
    if (l.spareId) {
      if (!isId(l.spareId)) return fail(TRY_AGAIN);
      out.push({ receipt_item_id: l.receiptItemId, spare_id: l.spareId });
    } else if (l.newItem) {
      if (!isId(l.newItem.subCategoryId)) return fail(`Item ${i + 1}: choose the category and sub-category.`);
      const name = String(l.newItem.name ?? "").trim();
      if (!name) return fail(`Item ${i + 1}: enter the item's name in the inventory.`);
      if (name.length > 120) return fail(`Item ${i + 1}: keep the name under 120 characters.`);
      const spec = l.newItem.spec ?? {};
      const parsed = parseSpecInputs(fieldsBySub.get(l.newItem.subCategoryId) ?? [], (key) => String(spec[key] ?? ""));
      if (!parsed.ok) return fail(`${name}: ${parsed.error}`);
      out.push({ receipt_item_id: l.receiptItemId, new_item: { name, sub_category_id: l.newItem.subCategoryId, spec_values: parsed.values } });
    } else {
      return fail(`Item ${i + 1}: choose the inventory item, or add a new one.`);
    }
  }
  if (out.length === 0) return fail("Choose where at least one item goes in the inventory.");
  const { data, error } = await supabase.rpc("add_receipt_to_inventory", { p_org: ctx.brand.id, p_receipt: receiptId, p_lines: out });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return {
    error: null,
    success: data === 1 ? "Added to the inventory. It can be issued to the requester now." : `${data} items added to the inventory. They can be issued now.`,
  };
}

/** What the category and sub-category popups get back. */
export type TaxonomyAddResult = ActionState & { id?: string; name?: string; description?: string | null; fields?: AssetField[] };

/** A new category, from the "Add to inventory" steps (the category popup). */
export async function addInventoryCategory(_prev: TaxonomyAddResult, formData: FormData): Promise<TaxonomyAddResult> {
  // The inventory keepers (owner, 10-12-2026); the database checks again.
  const { ctx, supabase } = await requireInventory();
  const n = String(formData.get("name") ?? "").trim().replace(/\s+/g, " ");
  const description = String(formData.get("description") ?? "").trim() || null;
  if (!n) return fail("Enter the category's name.");
  if (n.length > 60) return fail("Keep the category's name under 60 characters.");
  if ((description?.length ?? 0) > 300) return fail("Keep the description under 300 characters.");
  const { data, error } = await supabase.rpc("procurement_add_category", { p_org: ctx.brand.id, p_name: n, p_description: description });
  if (error) return fail(plainDbError(error, TRY_AGAIN, `${n} is already a category. Choose it from the list.`));
  return { error: null, success: `${n} added.`, id: data, name: n, description };
}

/** A new sub-category with its extra fields, from the "Add to inventory"
 *  steps (the sub-category popup). SLA priority and checklists keep their
 *  defaults; an Admin sets them on the Categories page (owner). */
export async function addInventorySubCategory(categoryId: string, _prev: TaxonomyAddResult, formData: FormData): Promise<TaxonomyAddResult> {
  const { ctx, supabase } = await requireInventory();
  if (!isId(categoryId)) return fail("Choose the category first.");
  const n = String(formData.get("name") ?? "").trim().replace(/\s+/g, " ");
  const description = String(formData.get("description") ?? "").trim() || null;
  if (!n) return fail("Enter the sub-category's name.");
  if (n.length > 60) return fail("Keep the sub-category's name under 60 characters.");
  if ((description?.length ?? 0) > 300) return fail("Keep the description under 300 characters.");
  const fields = parseAssetFields(formData.get("asset_fields"));
  if (!fields.ok) return fail(fields.error);
  const { data, error } = await supabase.rpc("procurement_add_sub_category", {
    p_org: ctx.brand.id,
    p_category: categoryId,
    p_name: n,
    p_description: description,
    p_asset_fields: fields.fields as unknown as Json,
  });
  if (error) return fail(plainDbError(error, TRY_AGAIN, `${n} is already in this category. Choose it from the list.`));
  return { error: null, success: `${n} added.`, id: data, name: n, description, fields: fields.fields };
}

export type IssueLineInput = { requisitionItemId: string; quantity: string };

/** Issue goods to the requester, out of the inventory, against the
 *  requisition. Assets wait for the requester to register them (owner,
 *  28-11-2026). Up to 2 decimals for consumables; whole units for assets. */
export async function issueToRequester(requisitionId: string, lines: IssueLineInput[], note: string): Promise<ReceiptResult> {
  const { ctx, supabase } = await requireProcurementDesk();
  if (!isId(requisitionId)) return fail(TRY_AGAIN);
  const out: Json[] = [];
  for (const l of Array.isArray(lines) ? lines : []) {
    if (!isId(l.requisitionItemId)) return fail(TRY_AGAIN);
    const q = String(l.quantity ?? "").trim() || "0";
    if (!/^\d{1,6}(\.\d{1,2})?$/.test(q)) return fail("Enter how many, as numbers (up to 2 decimals).");
    if (Number(q) === 0) continue;
    out.push({ requisition_item_id: l.requisitionItemId, quantity: q });
  }
  if (out.length === 0) return fail("Enter how many you are giving on at least one item.");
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

/** A service (owner, 28-11-2026): once the vendor says the work is done,
 *  ask the requester to check it. */
export async function askServiceCheck(poId: string): Promise<ReceiptResult> {
  const { ctx, supabase } = await requireProcurementDesk();
  if (!isId(poId)) return fail(TRY_AGAIN);
  const { error } = await supabase.rpc("ask_service_check", { p_org: ctx.brand.id, p_po: poId });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return { error: null, success: "The requester has been asked to check the work." };
}

/** After the requester confirms the work is done: the PO closes and the
 *  request is completed. */
export async function markServiceReceived(poId: string): Promise<ReceiptResult> {
  const { ctx, supabase } = await requireProcurementDesk();
  if (!isId(poId)) return fail(TRY_AGAIN);
  const { error } = await supabase.rpc("mark_service_received", { p_org: ctx.brand.id, p_po: poId });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return { error: null, success: "Marked received. The service is complete and the request closed." };
}
