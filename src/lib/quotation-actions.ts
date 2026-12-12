"use server";

import { refresh } from "next/cache";
import { requireModule, requireProcurementDesk } from "@/lib/auth";
import { parseDisplayDate } from "@/lib/dates";
import { plainDbError } from "@/lib/db-errors";
import { TRY_AGAIN, isId } from "@/lib/form-actions";
import { parseAmount, type QuoteLineDraft } from "@/lib/procurement";
import { quotationFields } from "@/lib/schemas/quotation";

// Quotations (owner's workflow, 24-11-2026). Standard: the Procurement
// Executive (or Manager) records them on the desk and sends them to the HOD,
// who selects one (desk or phone). Urgent: the Procurement Manager enters the
// vendor's prices and selects it. The database checks who, the minimum
// number and the reason, and starts the approvals that follow.

/** A saved quotation also gives its id, so its file can be put on it. */
export type QuotationResult = { error: string | null; success: string | null; id?: string };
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
  // The same rules as the wizard (src/lib/schemas/quotation.ts).
  const parsed = quotationFields.safeParse({
    vendorId: String(input.vendorId ?? ""),
    vendorRef: String(input.vendorRef ?? ""),
    quotedOn: String(input.quotedOn ?? ""),
    validUntil: String(input.validUntil ?? ""),
    deliveryDays: String(input.deliveryDays ?? ""),
    terms: String(input.terms ?? ""),
    notes: String(input.notes ?? ""),
    matchesSpec: Boolean(input.matchesSpec),
    lines: Array.isArray(input.lines) ? input.lines : [],
  });
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const item = issue?.path[0] === "lines" && typeof issue.path[1] === "number" ? `Item ${issue.path[1] + 1}: ` : "";
    return fail(`${item}${issue?.message ?? "Check the details."}`);
  }
  if (!isId(input.vendorId)) return fail("Choose the vendor.");
  const quotedOn = optionalDate(String(input.quotedOn ?? ""));
  const validUntil = optionalDate(String(input.validUntil ?? ""));
  const days = String(input.deliveryDays ?? "").trim();
  const lines = parsed.data.lines;

  const { data: savedId, error } = await supabase.rpc("save_quotation", {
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
  return { error: null, success: input.id ? "Quotation saved." : "Quotation added.", id: savedId ?? input.id ?? undefined };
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

export type NewVendorInput = { name: string; contactPerson: string; phone: string; email: string };
export type NewVendorResult = { error: string | null; vendor: { id: string; name: string } | null };

/** A new vendor while entering a quotation (owner, 27-11-2026): the
 *  Procurement Executive, Manager or an Admin. Admins keep the full details
 *  on the Vendors page. */
export async function addVendorForQuotation(input: NewVendorInput): Promise<NewVendorResult> {
  const { ctx, supabase } = await requireProcurementDesk();
  const name = String(input?.name ?? "").trim().replace(/\s+/g, " ");
  const contact = String(input?.contactPerson ?? "").trim();
  const phone = String(input?.phone ?? "").trim();
  const email = String(input?.email ?? "").trim().toLowerCase();
  const no = (error: string): NewVendorResult => ({ error, vendor: null });
  if (!name) return no("Enter the vendor's name.");
  if (name.length > 120) return no("Keep the vendor's name under 120 characters.");
  if (contact.length > 120) return no("Keep the contact person under 120 characters.");
  if (phone && !/^[+0-9 ()-]{3,20}$/.test(phone)) return no("Enter the phone number with digits, spaces and + ( ) - only.");
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return no("Enter a valid email address.");
  const { data, error } = await supabase.rpc("procurement_add_vendor", {
    p_org: ctx.brand.id,
    p_name: name,
    p_contact: contact || null,
    p_phone: phone || null,
    p_email: email || null,
  });
  if (error) return no(plainDbError(error, TRY_AGAIN, `${name} is already in the list. Choose it there.`));
  refresh();
  return { error: null, vendor: { id: data, name } };
}
