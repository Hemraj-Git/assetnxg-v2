"use server";

import { refresh } from "next/cache";
import { requireModule, requireStoreDesk } from "@/lib/auth";
import { parseDisplayDate } from "@/lib/dates";
import { plainDbError } from "@/lib/db-errors";
import { TRY_AGAIN, isId } from "@/lib/form-actions";

// Store requests (06 §B 5.11) and the monthly stock count (5.9). The
// database checks who may do what and says why not.

export type StoreResult = { error: string | null; success: string | null; id?: string };
const fail = (error: string): StoreResult => ({ error, success: null });
const whole = (s: string) => /^\d{1,7}$/.test(s);

export async function raiseMaterialRequest(input: { purpose: string; neededBy: string; lines: { spareId: string; quantity: string }[] }): Promise<StoreResult> {
  const { ctx, supabase } = await requireModule("procurement");
  const purpose = String(input.purpose ?? "").trim();
  if (!purpose) return fail("Say what it is for.");
  if (purpose.length > 300) return fail("Keep it under 300 characters.");
  const by = String(input.neededBy ?? "").trim();
  const neededBy = by ? parseDisplayDate(by) : null;
  if (by && !neededBy) return fail("Enter the date as DD-MM-YYYY, or leave it blank.");
  const lines = Array.isArray(input.lines) ? input.lines : [];
  if (lines.length === 0) return fail("Add at least one item.");
  for (const [i, l] of lines.entries()) {
    if (!isId(l.spareId)) return fail(`Item ${i + 1}: choose it from the store's list.`);
    const q = String(l.quantity ?? "").trim();
    if (!whole(q) || Number(q) < 1) return fail(`Item ${i + 1}: enter how many, as a whole number.`);
  }
  const { data, error } = await supabase.rpc("raise_material_request", {
    p_org: ctx.brand.id,
    p_purpose: purpose,
    p_needed_by: neededBy,
    p_lines: lines.map((l) => ({ spare_id: l.spareId, quantity: String(l.quantity).trim() })),
  });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return { error: null, success: "Sent to the store. You'll be told when it is ready.", id: data };
}

export async function cancelMaterialRequest(id: string, reason: string): Promise<StoreResult> {
  const { ctx, supabase } = await requireModule("procurement");
  if (!isId(id)) return fail(TRY_AGAIN);
  const { error } = await supabase.rpc("cancel_material_request", { p_org: ctx.brand.id, p_id: id, p_reason: String(reason ?? "").slice(0, 300) });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return { error: null, success: "Withdrawn." };
}

export async function requisitionFromMaterialRequest(id: string): Promise<StoreResult> {
  const { ctx, supabase } = await requireModule("procurement");
  if (!isId(id)) return fail(TRY_AGAIN);
  const { data, error } = await supabase.rpc("requisition_from_material_request", { p_org: ctx.brand.id, p_id: id });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return { error: null, success: "A purchase request is ready for what the store doesn't have. Check it and send it.", id: data };
}

export async function issueMaterialRequest(id: string, lines: { itemId: string; quantity: string }[]): Promise<StoreResult> {
  const { ctx, supabase } = await requireStoreDesk();
  if (!isId(id)) return fail(TRY_AGAIN);
  const given = (Array.isArray(lines) ? lines : []).map((l) => ({ item_id: l.itemId, quantity: String(l.quantity ?? "").trim() || "0" }));
  for (const l of given) {
    if (!isId(l.item_id)) return fail(TRY_AGAIN);
    if (!whole(l.quantity)) return fail("Enter how many you are giving, as whole numbers.");
  }
  const { data, error } = await supabase.rpc("issue_material_request", { p_org: ctx.brand.id, p_id: id, p_lines: given });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return { error: null, success: data === "closed" ? "Given, and the request is closed. The requester has been told." : "Given. The rest is still to give; the requester has been told." };
}

export async function closeMaterialRequest(id: string, note: string): Promise<StoreResult> {
  const { ctx, supabase } = await requireStoreDesk();
  if (!isId(id)) return fail(TRY_AGAIN);
  const n = String(note ?? "").trim();
  if (!n) return fail("Say why the rest isn't given.");
  const { error } = await supabase.rpc("close_material_request", { p_org: ctx.brand.id, p_id: id, p_note: n.slice(0, 300) });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return { error: null, success: "Closed. The requester has been told why." };
}

export async function startStockCount(): Promise<StoreResult> {
  const { ctx, supabase } = await requireStoreDesk();
  const { data, error } = await supabase.rpc("start_stock_count", { p_org: ctx.brand.id });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return { error: null, success: "Count started. Enter what you find on the shelves; save as you go.", id: data };
}

export type CountInput = { spareId: string; counted: string; reason: string };

export async function saveStockCount(id: string, lines: CountInput[]): Promise<StoreResult> {
  const { ctx, supabase } = await requireStoreDesk();
  if (!isId(id)) return fail(TRY_AGAIN);
  const rows = (Array.isArray(lines) ? lines : []).map((l) => ({
    spare_id: l.spareId,
    counted: String(l.counted ?? "").trim(),
    reason: String(l.reason ?? "").trim().slice(0, 200),
  }));
  for (const r of rows) {
    if (!isId(r.spare_id)) return fail(TRY_AGAIN);
    if (r.counted && !whole(r.counted)) return fail("Counts are whole numbers.");
  }
  const { error } = await supabase.rpc("save_stock_count", { p_org: ctx.brand.id, p_id: id, p_lines: rows });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return { error: null, success: "Saved." };
}

export async function finishStockCount(id: string, lines: CountInput[]): Promise<StoreResult> {
  const saved = await saveStockCount(id, lines);
  if (saved.error) return saved;
  const { ctx, supabase } = await requireStoreDesk();
  const { data, error } = await supabase.rpc("finish_stock_count", { p_org: ctx.brand.id, p_id: id });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return {
    error: null,
    success: data === 0 ? "Finished: everything matched." : `Finished: ${data} ${data === 1 ? "item was" : "items were"} corrected to what you counted.`,
  };
}
