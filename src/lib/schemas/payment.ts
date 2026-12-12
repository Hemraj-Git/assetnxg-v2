import { z } from "zod";
import { readAmount, scheduleProblem, type PartDraft } from "@/lib/payments";
import { PAYMENT_MODES, parseAmount } from "@/lib/procurement";
import { maxText, optionalDisplayDate, displayDate } from "./common";

// Payments (owner, 01-12-2026). The limit (what is left of a part, or to pay)
// comes from the page here; the Server Actions work it out again from the
// database and check against that.

/** An amount up to `left`, as readAmount says. */
const amountUpTo = (left: number, what?: string) =>
  z.string().superRefine((v, ctx) => {
    const r = readAmount(v, left, what);
    if ("error" in r) ctx.addIssue({ code: "custom", message: r.error });
  });

/** The Procurement Manager asks for a part to be paid (or sends it again). */
export const requestPaymentSchema = (left: number) =>
  z.object({
    amount: amountUpTo(left),
    invoiceNo: maxText(80),
    invoiceDate: optionalDisplayDate(),
    remarks: maxText(1000),
  });
export type RequestPaymentValues = z.infer<ReturnType<typeof requestPaymentSchema>>;

/** Accounts records a payment: when, how, the amount, TDS and the reference. */
export const recordPaymentSchema = (left: number) =>
  z
    .object({
      paidOn: displayDate("Enter the day it was paid."),
      mode: z.enum(PAYMENT_MODES),
      gross: amountUpTo(left),
      tds: z.string(),
      reference: maxText(120),
      remarks: maxText(1000),
    })
    .superRefine((p, ctx) => {
      const tds = parseAmount(p.tds);
      if (tds === "bad") ctx.addIssue({ code: "custom", path: ["tds"], message: "Enter the TDS as a number." });
      else {
        const gross = readAmount(p.gross, left);
        if ("value" in gross && (tds ?? 0) > gross.value) ctx.addIssue({ code: "custom", path: ["tds"], message: "It can't be more than the amount." });
      }
      if (p.mode !== "cash" && !p.reference.trim()) ctx.addIssue({ code: "custom", path: ["reference"], message: "Needed, e.g. the UTR or cheque number." });
    });
export type RecordPaymentValues = z.infer<ReturnType<typeof recordPaymentSchema>>;

/** A payment schedule's parts, as scheduleProblem checks them (a plan, or a
 *  purchase order's schedule). */
export const scheduleParts = (opts: { service?: boolean; plan?: boolean } = {}) =>
  z.array(z.custom<PartDraft>(() => true)).superRefine((parts, ctx) => {
    const problem = scheduleProblem(parts, opts);
    if (problem) ctx.addIssue({ code: "custom", message: problem });
  });

/** A payment plan (PO terms page). */
export const paymentPlanSchema = z.object({
  name: z
    .string()
    .refine((v) => v.trim().length > 0, "Give it a short name.")
    .refine((v) => v.trim().length <= 80, "Keep it under 80 characters."),
  parts: scheduleParts({ plan: true }),
  isDefault: z.boolean(),
  active: z.boolean(),
});
export type PaymentPlanValues = z.infer<typeof paymentPlanSchema>;

/** A purchase order's payment schedule. */
export const poScheduleSchema = (service: boolean) => z.object({ parts: scheduleParts({ service }) });
export type PoScheduleValues = { parts: PartDraft[] };

/** Ask for several full parts at once: each its own invoice details, one remark for all. */
export const bulkAskSchema = z.object({
  rows: z.record(z.string(), z.object({ invoiceNo: maxText(80), invoiceDate: optionalDisplayDate() })),
  remarks: maxText(1000),
});
export type BulkAskValues = z.infer<typeof bulkAskSchema>;
