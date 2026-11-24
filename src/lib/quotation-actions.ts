"use server";

import { refresh } from "next/cache";
import { requireModule, requireProcurementDesk } from "@/lib/auth";
import { parseDisplayDate } from "@/lib/dates";
import { plainDbError } from "@/lib/db-errors";
import { TRY_AGAIN, isId } from "@/lib/form-actions";
import { parseAmount, quoteLineProblem, type QuoteLineDraft } from "@/lib/procurement";

// Quotations (owner's workflow, 24-11-2026). Standard: the Procurement
// Executive (or Manager) records them on the desk and sends them to the HOD,
// who selects one (desk or phone). Urgent: the Procurement Manager enters the
// vendor's prices and selects it. The database checks who, the minimum
// number and the reason, and starts the approvals that follow.

export type QuotationResult = { error: string | null; success: string | null };
const fail = (error: string): QuotationResult => ({ error, success: null });

export type QuotationInput = {
  id: string | null;
  requisitionId: string;
  vendorId: string;
  vendorRef: string;
  /** DD-MM-YYYY, or blank. */
  quotedOn: string;
  validUntil: string;
  deliveryDays: string;
  terms: string;
  matchesSpec: boolean;
  notes: string;
  lines: QuoteLineDraft[];
};

const optionalDate = (s: string): string | null | "bad" => (s.trim() ? (parseDisplayDate(s.trim()) ?? "bad") : null);

export async function saveQuotation(input: QuotationInput): Promise<QuotationResult> {
  const { ctx, supabase } = await requireProcurementDesk();
  if ((input.id !== null && !isId(input.id)) || !isId(input.requisitionId)) return fail(TRY_AGAIN);
  if (!isId(input.vendorId)) return fail("Choose the vendor.");
  const quotedOn = optionalDate(String(input.quotedOn ?? ""));
  const validUntil = optionalDate(String(input.validUntil ?? ""));
  if (quotedOn === "bad" || validUntil === "bad") return fail("Enter dates as DD-MM-YYYY.");
  const days = String(input.deliveryDays ?? "").trim();
  if (days && (!/^\d{1,4}$/.test(days) || Number(days) > 3650)) return fail("Delivery is a number of days.");
  const lines = Array.isArray(input.lines) ? input.lines : [];
  for (const [i, line] of lines.entries()) {
    const problem = quoteLineProblem(line);
    if (problem) return fail(`Item ${i + 1}: ${problem}`);
  }
  for (const [label, value, max] of [
    ["vendor's reference", input.vendorRef, 80],
    ["terms", input.terms, 2000],
    ["notes", input.notes, 2000],
  ] as const) {
    if (String(value ?? "").trim().length > max) return fail(`Keep the ${label} under ${max.toLocaleString("en-IN")} characters.`);
  }

  const { error } = await supabase.rpc("save_quotation", {
    p_org: ctx.brand.id,
    p_id: input.id,
    p_requisition: input.requisitionId,
    p_vendor: input.vendorId,
    p_vendor_ref: String(input.vendorRef ?? "").trim() || null,
    p_quoted_on: quotedOn,
    p_valid_until: validUntil,
    p_delivery_days: days ? Number(days) : null,
    p_terms: String(input.terms ?? "").trim() || null,
    p_matches_spec: Boolean(input.matchesSpec),
    p_notes: String(input.notes ?? "").trim() || null,
    p_lines: lines.map((l) => {
      const price = parseAmount(l.unitPrice);
      const tax = l.taxPercent.replace(/[%\s]/g, "");
      return { requisition_item_id: l.requisitionItemId, unit_price: typeof price === "number" ? String(price) : "", tax_percent: tax || "0" };
    }),
  });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return { error: null, success: input.id ? "Quotation saved." : "Quotation added." };
}

export async function withdrawQuotation(id: string, reason: string): Promise<QuotationResult> {
  const { ctx, supabase } = await requireProcurementDesk();
  if (!isId(id)) return fail(TRY_AGAIN);
  const why = String(reason ?? "").trim();
  if (why.length > 300) return fail("Keep the reason under 300 characters.");
  const { error } = await supabase.rpc("withdraw_quotation", { p_org: ctx.brand.id, p_id: id, p_reason: why || null });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return { error: null, success: "Quotation withdrawn. It stays on record and no longer counts." };
}

/** The Executive sends the quotations to the HOD to select one (standard). */
export async function sendQuotationsToHod(requisitionId: string): Promise<QuotationResult> {
  const { ctx, supabase } = await requireProcurementDesk();
  if (!isId(requisitionId)) return fail(TRY_AGAIN);
  const { error } = await supabase.rpc("send_quotations_to_hod", { p_org: ctx.brand.id, p_req: requisitionId });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return { error: null, success: "Sent to the HOD to select one." };
}

/** Select the quotation: the HOD (standard, from the desk or the phone), or
 *  the Procurement Manager (urgent). */
export async function chooseQuotation(id: string, reason: string): Promise<QuotationResult> {
  const { ctx, supabase } = await requireModule("procurement");
  if (!isId(id)) return fail(TRY_AGAIN);
  const why = String(reason ?? "").trim();
  if (!why) return fail("Say why this one, e.g. \"lowest price that meets the specification\".");
  if (why.length > 500) return fail("Keep the reason under 500 characters.");
  const { data, error } = await supabase.rpc("choose_quotation", { p_org: ctx.brand.id, p_quote: id, p_reason: why });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return {
    error: null,
    success: data === "approved" ? "Selected. No further approval was needed: the purchase order comes next." : "Selected. It now goes for approval.",
  };
}
