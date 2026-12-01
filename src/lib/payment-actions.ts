"use server";

import { refresh } from "next/cache";
import { requireModule, requireProcurementDesk, requireRequisitionsDesk } from "@/lib/auth";
import { parseDisplayDate } from "@/lib/dates";
import { plainDbError } from "@/lib/db-errors";
import { TRY_AGAIN, isId } from "@/lib/form-actions";
import { CRITERIA, MAX_PARTS, isPaymentDue, readAmount, scheduleProblem, type Criterion, type PartDraft, type Ratings } from "@/lib/payments";
import { PAYMENT_MODES, parseAmount } from "@/lib/procurement";
import type { Json } from "@/lib/supabase/database.types";

// Payments, document checks and vendor evaluation (owner, 01-12-2026). The
// database checks the role, the step and the amounts again, and says why not.

export type PaymentResult = { error: string | null; success: string | null; id?: string };
const fail = (error: string): PaymentResult => ({ error, success: null });
const done = (success: string, id?: string): PaymentResult => {
  refresh();
  return { error: null, success, id };
};
const str = (v: unknown) => String(v ?? "").trim();
/** DD-MM-YYYY → ISO; "" → null; undefined when it isn't a date. */
const date = (v: unknown): string | null | undefined => (str(v) ? (parseDisplayDate(str(v)) ?? undefined) : null);

function cleanParts(input: unknown): PartDraft[] {
  return (Array.isArray(input) ? input : []).slice(0, MAX_PARTS + 1).map((p) => ({
    label: str(p?.label),
    percent: str(p?.percent),
    due: isPaymentDue(p?.due) ? p.due : "after_receipt",
    days: str(p?.days) || "0",
    date: str(p?.date),
  }));
}

/** How the PO is paid (the Procurement Manager, on a draft). */
export async function savePaymentSchedule(poId: string, input: PartDraft[]): Promise<PaymentResult> {
  const { ctx, supabase } = await requireProcurementDesk();
  if (!isId(poId)) return fail(TRY_AGAIN);
  const parts = cleanParts(input);
  const problem = scheduleProblem(parts);
  if (problem) return fail(problem);
  const rows: Json[] = [];
  for (const [i, p] of parts.entries()) {
    const on = p.due === "on_date" ? date(p.date) : null;
    if (p.due === "on_date" && !on) return fail(`Part ${i + 1}: enter the date as DD-MM-YYYY.`);
    rows.push({ label: p.label, percent: p.percent, due: p.due, days: p.days, ...(on ? { date: on } : {}) });
  }
  const { error } = await supabase.rpc("set_po_payment_parts", { p_org: ctx.brand.id, p_po: poId, p_parts: rows });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  return done("Payment schedule saved.");
}

/** A payment plan a PO can start from (the Procurement Manager or an Admin). */
export async function savePaymentPlan(input: { id: string | null; name: string; parts: PartDraft[]; isDefault: boolean; active: boolean }): Promise<PaymentResult> {
  const { ctx, supabase } = await requireRequisitionsDesk();
  if (!ctx.roles.includes("admin") && !ctx.roles.includes("procurement_manager")) return fail("Only the Procurement Manager or an Admin changes the payment plans.");
  if (input.id !== null && !isId(input.id)) return fail(TRY_AGAIN);
  const name = str(input.name);
  if (!name || name.length > 80) return fail("Give it a short name (up to 80 characters).");
  const parts = cleanParts(input.parts);
  const problem = scheduleProblem(parts, { plan: true });
  if (problem) return fail(problem);
  const isDefault = Boolean(input.isDefault) && Boolean(input.active);
  // One default: the old one stops being it first.
  if (isDefault) {
    let clear = supabase.from("payment_plan_templates").update({ is_default: false }).eq("organization_id", ctx.brand.id).eq("is_default", true);
    if (input.id) clear = clear.neq("id", input.id);
    const { error } = await clear;
    if (error) return fail(plainDbError(error, TRY_AGAIN));
  }
  const row = {
    name,
    parts: parts.map((p) => ({ label: p.label, percent: Number(p.percent), due: p.due, days: Number(p.days) })) as unknown as Json,
    is_default: isDefault,
    active: Boolean(input.active),
  };
  const { error } = input.id
    ? await supabase.from("payment_plan_templates").update(row).eq("id", input.id).eq("organization_id", ctx.brand.id)
    : await supabase.from("payment_plan_templates").insert({ ...row, organization_id: ctx.brand.id });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  return done(input.id ? "Payment plan saved." : "Payment plan added.");
}

export type PaymentInput = { amount: string; remarks: string; invoiceNo: string; invoiceDate: string };

function readPayment(input: PaymentInput): { error: string } | { amount: number; remarks: string | null; invoiceNo: string | null; invoiceDate: string | null } {
  const amount = readAmount(str(input.amount), Number.MAX_SAFE_INTEGER / 100);
  if ("error" in amount) return amount;
  const on = date(input.invoiceDate);
  if (on === undefined) return { error: "Enter the invoice date as DD-MM-YYYY." };
  if (str(input.remarks).length > 1000) return { error: "Keep the remarks under 1,000 characters." };
  if (str(input.invoiceNo).length > 80) return { error: "Keep the invoice number under 80 characters." };
  return { amount: amount.value, remarks: str(input.remarks) || null, invoiceNo: str(input.invoiceNo) || null, invoiceDate: on };
}

/** The Procurement Manager asks for a part to be paid. */
export async function requestPayment(poId: string, partId: string, input: PaymentInput): Promise<PaymentResult> {
  const { ctx, supabase } = await requireProcurementDesk();
  if (!isId(poId) || !isId(partId)) return fail(TRY_AGAIN);
  const v = readPayment(input);
  if ("error" in v) return fail(v.error);
  const { data, error } = await supabase.rpc("request_payment", {
    p_org: ctx.brand.id,
    p_po: poId,
    p_part: partId,
    p_amount: v.amount,
    p_remarks: v.remarks,
    p_invoice_no: v.invoiceNo,
    p_invoice_date: v.invoiceDate,
  });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  return done("Payment asked for. It is sent for approval.", data);
}

/** Sent back: change it and send it again. */
export async function resubmitPayment(id: string, input: PaymentInput): Promise<PaymentResult> {
  const { ctx, supabase } = await requireProcurementDesk();
  if (!isId(id)) return fail(TRY_AGAIN);
  const v = readPayment(input);
  if ("error" in v) return fail(v.error);
  const { error } = await supabase.rpc("resubmit_payment", {
    p_org: ctx.brand.id,
    p_request: id,
    p_amount: v.amount,
    p_remarks: v.remarks,
    p_invoice_no: v.invoiceNo,
    p_invoice_date: v.invoiceDate,
  });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  return done("Sent for approval again.");
}

export async function cancelPayment(id: string, reason: string): Promise<PaymentResult> {
  const { ctx, supabase } = await requireProcurementDesk();
  if (!isId(id)) return fail(TRY_AGAIN);
  if (!str(reason)) return fail("Say why it is cancelled.");
  const { error } = await supabase.rpc("cancel_payment_request", { p_org: ctx.brand.id, p_request: id, p_reason: str(reason).slice(0, 300) });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  return done("Cancelled. The amount can be asked for again.");
}

/** A payment step decided, on the desk or the phone. Anyone "Who approves
 *  what" names can have one, so this only needs procurement switched on. */
export async function decidePayment(approvalId: string, decision: "approve" | "send_back" | "reject", remarks: string): Promise<PaymentResult> {
  const { ctx, supabase } = await requireModule("procurement");
  if (!isId(approvalId) || !["approve", "send_back", "reject"].includes(decision)) return fail(TRY_AGAIN);
  if (decision !== "approve" && !str(remarks)) return fail("Say why, so they know what to change.");
  if (str(remarks).length > 1000) return fail("Keep the remarks under 1,000 characters.");
  const { error } = await supabase.rpc("decide_approval", { p_org: ctx.brand.id, p_approval: approvalId, p_decision: decision, p_remarks: str(remarks) || null });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  return done(decision === "approve" ? "Approved." : decision === "reject" ? "Rejected. The Procurement Manager is told why." : "Sent back to the Procurement Manager.");
}

export type RecordPaymentInput = { paidOn: string; mode: string; reference: string; gross: string; tds: string; remarks: string };

/** Accounts records what was paid. */
export async function recordPayment(id: string, input: RecordPaymentInput): Promise<PaymentResult> {
  const { ctx, supabase } = await requireProcurementDesk();
  if (!isId(id)) return fail(TRY_AGAIN);
  const on = date(input.paidOn);
  if (!on) return fail("Enter the day it was paid as DD-MM-YYYY.");
  if (!(PAYMENT_MODES as readonly string[]).includes(input.mode)) return fail("Choose how it was paid.");
  if (input.mode !== "cash" && !str(input.reference)) return fail("Enter the reference, e.g. the UTR or cheque number.");
  if (str(input.reference).length > 120) return fail("Keep the reference under 120 characters.");
  if (str(input.remarks).length > 1000) return fail("Keep the remarks under 1,000 characters.");
  const gross = readAmount(str(input.gross), Number.MAX_SAFE_INTEGER / 100);
  if ("error" in gross) return fail(gross.error);
  const tds = parseAmount(str(input.tds));
  if (tds === "bad") return fail("Enter the TDS as a number, or leave it blank.");
  if ((tds ?? 0) > gross.value) return fail("The TDS is part of the amount, so it can't be more than it.");
  const { data, error } = await supabase.rpc("record_payment", {
    p_org: ctx.brand.id,
    p_request: id,
    p_paid_on: on,
    p_mode: input.mode,
    p_reference: str(input.reference) || null,
    p_gross: gross.value,
    p_tds: tds ?? 0,
    p_remarks: str(input.remarks) || null,
  });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  return done(data === "paid" ? "Recorded. It is paid in full." : "Recorded. Some of it is still to pay.");
}

/** A payment recorded by mistake: a reversal, never a deletion. */
export async function reversePayment(paymentId: string, reason: string): Promise<PaymentResult> {
  const { ctx, supabase } = await requireProcurementDesk();
  if (!isId(paymentId)) return fail(TRY_AGAIN);
  if (!str(reason)) return fail("Say why it is reversed.");
  const { error } = await supabase.rpc("reverse_payment", { p_org: ctx.brand.id, p_payment: paymentId, p_reason: str(reason).slice(0, 500) });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  return done("Reversed. The amount is to pay again.");
}

/** The Executive (or Manager) marks a document received, or puts it back. */
export async function confirmDocument(checkId: string, received: boolean, note: string): Promise<PaymentResult> {
  const { ctx, supabase } = await requireProcurementDesk();
  if (!isId(checkId)) return fail(TRY_AGAIN);
  const { data, error } = await supabase.rpc("confirm_po_document", { p_org: ctx.brand.id, p_check: checkId, p_received: received === true, p_note: str(note).slice(0, 500) || null });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  return done(data === "completed" ? "Marked received. Everything is in, so the requisition is completed." : received ? "Marked received." : "Put back to not received.");
}

/** The Manager says a document isn't needed, and why. */
export async function waiveDocument(checkId: string, reason: string): Promise<PaymentResult> {
  const { ctx, supabase } = await requireProcurementDesk();
  if (!isId(checkId)) return fail(TRY_AGAIN);
  if (!str(reason)) return fail("Say why it isn't needed.");
  const { data, error } = await supabase.rpc("waive_po_document", { p_org: ctx.brand.id, p_check: checkId, p_reason: str(reason).slice(0, 500) });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  return done(data === "completed" ? "Waived. Everything else is in, so the requisition is completed." : "Waived.");
}

/** The vendor rated on the criteria, with remarks. The database decides if
 *  Past Performance is needed (not on the vendor's first evaluation). */
export async function saveEvaluation(poId: string, ratings: Ratings, remarks: string): Promise<PaymentResult> {
  const { ctx, supabase } = await requireProcurementDesk();
  if (!isId(poId)) return fail(TRY_AGAIN);
  const rated = (c: Criterion) => {
    const n = ratings?.[c];
    return typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= 5;
  };
  const noPast = (ratings?.past_performance ?? null) === null;
  if (!CRITERIA.every((c) => (c === "past_performance" && noPast) || rated(c))) return fail("Rate every criterion from 1 to 5.");
  if (!str(remarks)) return fail("Write your remarks.");
  if (str(remarks).length > 1000) return fail("Keep the remarks under 1,000 characters.");
  const { error } = await supabase.rpc("save_vendor_evaluation", {
    p_org: ctx.brand.id,
    p_po: poId,
    p_ratings: Object.fromEntries(CRITERIA.map((c) => [c, ratings[c]])),
    p_remarks: str(remarks),
  });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  return done("Evaluation saved.");
}
