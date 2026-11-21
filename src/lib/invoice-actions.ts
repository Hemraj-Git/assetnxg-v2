"use server";

import { refresh } from "next/cache";
import { requireProcurementDesk } from "@/lib/auth";
import { parseDisplayDate } from "@/lib/dates";
import { plainDbError } from "@/lib/db-errors";
import { TRY_AGAIN, isId } from "@/lib/form-actions";
import { parseAmount, type PaymentMode } from "@/lib/procurement";

// Vendor invoices and payments (06 §B 5.10). The database does the
// three-way match and checks each role and step.

export type InvoiceResult = { error: string | null; success: string | null; id?: string };
const fail = (error: string): InvoiceResult => ({ error, success: null });

export type InvoiceLineInput = { poItemId: string; quantity: string; unitPrice: string; taxPercent: string };

export async function saveInvoice(input: {
  id: string | null;
  poId: string;
  vendorInvoiceNo: string;
  invoiceDate: string;
  statedTotal: string;
  lines: InvoiceLineInput[];
}): Promise<InvoiceResult> {
  const { ctx, supabase } = await requireProcurementDesk();
  if ((input.id !== null && !isId(input.id)) || !isId(input.poId)) return fail(TRY_AGAIN);
  const no = String(input.vendorInvoiceNo ?? "").trim();
  if (!no) return fail("Enter the vendor's invoice number.");
  if (no.length > 80) return fail("Keep the invoice number under 80 characters.");
  const date = parseDisplayDate(String(input.invoiceDate ?? "").trim());
  if (!date) return fail("Enter the invoice date as DD-MM-YYYY.");
  const total = parseAmount(String(input.statedTotal ?? ""));
  if (total === null || total === "bad") return fail("Enter the invoice total as printed, for example 5,120.00.");
  const lines = [];
  for (const [i, l] of (Array.isArray(input.lines) ? input.lines : []).entries()) {
    if (!isId(l.poItemId)) return fail(TRY_AGAIN);
    const price = parseAmount(String(l.unitPrice ?? ""));
    if (price === "bad") return fail(`Line ${i + 1}: enter the price as a number.`);
    const qty = String(l.quantity ?? "").trim() || "0";
    if (!/^\d{1,9}(\.\d{1,3})?$/.test(qty)) return fail(`Line ${i + 1}: enter the quantity billed.`);
    const tax = String(l.taxPercent ?? "").replace(/[%\s]/g, "") || "0";
    if (!/^\d{1,3}(\.\d{1,2})?$/.test(tax) || Number(tax) > 100) return fail(`Line ${i + 1}: tax is a percentage from 0 to 100.`);
    lines.push({ po_item_id: l.poItemId, quantity: qty, unit_price: price === null ? "" : String(price), tax_percent: tax });
  }
  const { data, error } = await supabase.rpc("save_invoice", {
    p_org: ctx.brand.id,
    p_id: input.id,
    p_po: input.poId,
    p_vendor_invoice_no: no,
    p_invoice_date: date,
    p_stated_total: total,
    p_lines: lines,
  });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  let id = input.id ?? undefined;
  if (!id) {
    const { data: row } = await supabase
      .from("invoices")
      .select("id")
      .eq("organization_id", ctx.brand.id)
      .eq("po_id", input.poId)
      .eq("vendor_invoice_no", no)
      .neq("status", "cancelled")
      .maybeSingle();
    id = row?.id;
  }
  return {
    error: null,
    success: data === "verified" ? "Verified: it matches the purchase order and what was received." : "Saved, but it doesn't match. See what's wrong below.",
    id,
  };
}

const simple = async (rpc: () => PromiseLike<{ error: { code?: string; message: string } | null }>, done: string): Promise<InvoiceResult> => {
  const { error } = await rpc();
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return { error: null, success: done };
};

export async function recordShortcoming(id: string, note: string): Promise<InvoiceResult> {
  const { ctx, supabase } = await requireProcurementDesk();
  if (!isId(id)) return fail(TRY_AGAIN);
  const n = String(note ?? "").trim();
  if (!n) return fail("Say what was sent to the vendor.");
  return simple(() => supabase.rpc("record_invoice_shortcoming", { p_org: ctx.brand.id, p_id: id, p_note: n.slice(0, 1000) }), "Noted what was sent to the vendor.");
}

export async function acceptMismatch(id: string, reason: string): Promise<InvoiceResult> {
  const { ctx, supabase } = await requireProcurementDesk();
  if (!isId(id)) return fail(TRY_AGAIN);
  const r = String(reason ?? "").trim();
  if (!r) return fail("Say why it is accepted as it is.");
  return simple(() => supabase.rpc("accept_invoice_mismatch", { p_org: ctx.brand.id, p_id: id, p_reason: r.slice(0, 500) }), "Accepted. It can now go to Accounts.");
}

export async function forwardInvoice(id: string): Promise<InvoiceResult> {
  const { ctx, supabase } = await requireProcurementDesk();
  if (!isId(id)) return fail(TRY_AGAIN);
  return simple(() => supabase.rpc("forward_invoice", { p_org: ctx.brand.id, p_id: id }), "Sent to Accounts. They have been told.");
}

export async function recordPayment(input: { id: string; paidOn: string; mode: PaymentMode; reference: string; amount: string }): Promise<InvoiceResult> {
  const { ctx, supabase } = await requireProcurementDesk();
  if (!isId(input.id)) return fail(TRY_AGAIN);
  const on = parseDisplayDate(String(input.paidOn ?? "").trim());
  if (!on) return fail("Enter the date it was paid as DD-MM-YYYY.");
  const amount = parseAmount(String(input.amount ?? ""));
  if (amount === null || amount === "bad" || amount <= 0) return fail("Enter the amount paid.");
  const ref = String(input.reference ?? "").trim();
  if (ref.length > 120) return fail("Keep the reference under 120 characters.");
  const { data, error } = await supabase.rpc("record_payment", {
    p_org: ctx.brand.id,
    p_invoice: input.id,
    p_paid_on: on,
    p_mode: input.mode,
    p_reference: ref || null,
    p_amount: amount,
  });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return { error: null, success: data === "paid" ? "Payment recorded. The invoice is paid in full." : "Payment recorded. Some is still due." };
}

export async function cancelInvoice(id: string, reason: string): Promise<InvoiceResult> {
  const { ctx, supabase } = await requireProcurementDesk();
  if (!isId(id)) return fail(TRY_AGAIN);
  const r = String(reason ?? "").trim();
  if (!r) return fail("Say why it is cancelled.");
  return simple(() => supabase.rpc("cancel_invoice", { p_org: ctx.brand.id, p_id: id, p_reason: r.slice(0, 300) }), "Invoice cancelled.");
}
