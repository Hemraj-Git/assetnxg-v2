"use server";

import { refresh } from "next/cache";
import { requireModule } from "@/lib/auth";
import { parseDisplayDate } from "@/lib/dates";
import { plainDbError } from "@/lib/db-errors";
import { TRY_AGAIN, isId } from "@/lib/form-actions";

// Goods receipts (06 §B 5.8). Recorded on the desk; the requester's check
// can come from the phone. The database checks each role and step.

export type ReceiptResult = { error: string | null; success: string | null; id?: string };
const fail = (error: string): ReceiptResult => ({ error, success: null });

export type ReceiptLineInput = {
  poItemId: string;
  received: string;
  accepted: string;
  rejected: string;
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
  const { ctx, supabase } = await requireModule("procurement");
  if ((input.id !== null && !isId(input.id)) || !isId(input.poId)) return fail(TRY_AGAIN);
  const on = parseDisplayDate(String(input.receivedOn ?? "").trim());
  if (!on) return fail("Enter the date the goods arrived as DD-MM-YYYY.");
  const lines: Record<string, string | boolean | null>[] = [];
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
    success: input.id ? "Receipt saved. The checks are done again." : "Receipt recorded. The requester and the Security Supervisor check it next.",
    id: data,
  };
}

/** The requester's or the Security Supervisor's check. */
export async function checkReceipt(id: string, as: "requester" | "security", okay: boolean, remarks: string): Promise<ReceiptResult> {
  const { ctx, supabase } = await requireModule("procurement");
  if (!isId(id) || (as !== "requester" && as !== "security")) return fail(TRY_AGAIN);
  const note = String(remarks ?? "").trim();
  if (!okay && !note) return fail("Say what is wrong.");
  if (note.length > 1000) return fail("Keep the remarks under 1,000 characters.");
  const { error } = await supabase.rpc("check_goods_receipt", { p_org: ctx.brand.id, p_id: id, p_as: as, p_ok: Boolean(okay), p_remarks: note || null });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return { error: null, success: okay ? "Checked: all as ordered." : "Checked, with the problem noted." };
}

export async function signOffReceipt(id: string): Promise<ReceiptResult> {
  const { ctx, supabase } = await requireModule("procurement");
  if (!isId(id)) return fail(TRY_AGAIN);
  const { data, error } = await supabase.rpc("sign_off_goods_receipt", { p_org: ctx.brand.id, p_id: id });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return {
    error: null,
    success: data === "received" ? "Signed off. Everything ordered has now arrived." : "Signed off. The rest of the order is still due.",
  };
}

export async function cancelReceipt(id: string, reason: string): Promise<ReceiptResult> {
  const { ctx, supabase } = await requireModule("procurement");
  if (!isId(id)) return fail(TRY_AGAIN);
  const why = String(reason ?? "").trim();
  if (!why) return fail("Say why it is cancelled.");
  const { error } = await supabase.rpc("cancel_goods_receipt", { p_org: ctx.brand.id, p_id: id, p_reason: why.slice(0, 300) });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return { error: null, success: "Receipt cancelled." };
}
