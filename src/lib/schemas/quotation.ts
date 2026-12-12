import { z } from "zod";
import { quoteLineProblem } from "@/lib/procurement";
import { endsBefore, maxText, optionalDisplayDate, optionalWholeNumber } from "./common";

// A quotation's details (owner, 10-12-2026). The same rules in the browser
// (the five-step wizard, React Hook Form) and in saveQuotation.

const line = z
  .object({ requisitionItemId: z.string(), unitPrice: z.string(), taxPercent: z.string() })
  .superRefine((l, ctx) => {
    const problem = quoteLineProblem(l);
    if (problem) ctx.addIssue({ code: "custom", path: [problem.startsWith("Tax") ? "taxPercent" : "unitPrice"], message: problem });
  });

export const quotationObject = z.object({
  vendorId: z.string().refine((v) => v.length > 0, "Choose the vendor."),
  vendorRef: maxText(80),
  quotedOn: optionalDisplayDate(),
  validUntil: optionalDisplayDate(),
  deliveryDays: optionalWholeNumber(3650, "Enter a number of days."),
  terms: maxText(2000),
  notes: maxText(2000),
  matchesSpec: z.boolean(),
  lines: z.array(line),
});

/** Checks across fields (valid until on or after the quotation date). */
export function checkQuotation(q: { quotedOn: string; validUntil: string }, ctx: z.RefinementCtx) {
  if (endsBefore(q.quotedOn, q.validUntil)) ctx.addIssue({ code: "custom", path: ["validUntil"], message: "It can't end before the quotation date." });
}

/** What saveQuotation accepts. */
export const quotationFields = quotationObject.superRefine(checkQuotation);

export type QuotationFields = z.infer<typeof quotationFields>;

/** Which fields each step of the wizard holds (checked before Continue). */
export const QUOTATION_STEP_FIELDS = [
  ["vendorId", "vendorRef", "quotedOn", "validUntil", "deliveryDays"],
  ["lines"],
  ["terms", "notes", "matchesSpec"],
  ["file"],
  [],
] as const;
