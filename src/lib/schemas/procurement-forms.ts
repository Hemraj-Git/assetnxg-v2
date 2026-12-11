import { z } from "zod";
import { pickProblem, type InventoryLists } from "@/lib/inventory-steps";
import { parseAmount } from "@/lib/procurement";
import { itemChange, itemProblemText } from "@/lib/purchase-file";
import { fileProblem } from "@/lib/procurement-files";
import { displayDate, maxText, optionalDisplayDate, requiredText } from "./common";

// Smaller procurement forms: the same rules in the form (React Hook Form)
// and, where the Server Action has the same information, there too.

/** Register an issued asset: where it is, its name, serial, installed on,
 *  and its category's details (required ones must be filled). */
export const registerAssetSchema = (fields: readonly { key: string; label: string; required: boolean }[]) =>
  z
    .object({
      buildingId: z.string(),
      roomId: z.string().refine((v) => v.length > 0, "Choose where it is."),
      name: requiredText("Give it a name.", 120),
      serial: maxText(80),
      installedOn: displayDate("Enter the day it was installed."),
      spec: z.record(z.string(), z.string()),
    })
    .superRefine((v, ctx) => {
      for (const f of fields) {
        if (f.required && !(v.spec[f.key] ?? "").trim()) ctx.addIssue({ code: "custom", path: ["spec", f.key], message: `Enter the ${f.label.toLowerCase()}.` });
      }
    });
export type RegisterAssetValues = z.infer<ReturnType<typeof registerAssetSchema>>;

/** What the vendor said about an order (owner, 28-11-2026). */
export const vendorUpdateSchema = z
  .object({
    kind: z.string(),
    note: maxText(1000, "Keep the note under 1,000 characters."),
    newDate: optionalDisplayDate(),
    ref: maxText(120, "Keep the reference under 120 characters."),
  })
  .superRefine((v, ctx) => {
    if (v.kind === "new_date" && !v.newDate.trim()) ctx.addIssue({ code: "custom", path: ["newDate"], message: "Enter the new date." });
    if (v.kind === "note" && !v.note.trim()) ctx.addIssue({ code: "custom", path: ["note"], message: "Write what the vendor said." });
  });
export type VendorUpdateValues = z.infer<typeof vendorUpdateSchema>;

/** A document the vendor sent: an optional note and file. */
export const receivedDocumentSchema = z.object({
  note: maxText(500),
  file: z.custom<File | null>(() => true).superRefine((f, ctx) => {
    if (!f) return;
    const p = fileProblem(f);
    if (p) ctx.addIssue({ code: "custom", message: p });
  }),
});
export type ReceivedDocumentValues = z.infer<typeof receivedDocumentSchema>;

/** A vendor's evaluation: every criterion rated 1 to 5, and the remarks. */
export const evaluationSchema = (criteria: readonly string[]) =>
  z
    .object({ ratings: z.record(z.string(), z.number().int().min(1).max(5).optional()), remarks: maxText(1000) })
    .superRefine((v, ctx) => {
      for (const c of criteria) if (!v.ratings[c]) ctx.addIssue({ code: "custom", path: ["ratings", c], message: "Rate it from 1 to 5." });
      if (!v.remarks.trim()) ctx.addIssue({ code: "custom", path: ["remarks"], message: "Write your remarks." });
    });
export type EvaluationValues = z.infer<ReturnType<typeof evaluationSchema>>;

/** A purchase order's terms (delivery terms, other payment notes, method,
 *  mode, what the vendor must provide). */
export const poTermsSchema = z.object({
  deliveryTerms: maxText(4000),
  paymentNotes: maxText(2000),
  paymentMode: z.string(),
  deliveryMethod: z.string(),
  ticked: z.array(z.string()),
});
export type PoTermsValues = z.infer<typeof poTermsSchema>;

/** A PO terms template (delivery terms). */
export const termTemplateSchema = z.object({
  name: requiredText("Give it a short name (up to 80 characters).", 80),
  body: requiredText("Write the text (up to 4,000 characters).", 4000),
  isDefault: z.boolean(),
  active: z.boolean(),
});
export type TermTemplateValues = z.infer<typeof termTemplateSchema>;

/** An item the vendor must provide, on the PO checklist. */
export const checklistItemSchema = z.object({
  heading: z.string(),
  label: requiredText("Write the item (up to 120 characters).", 120),
  defaultOn: z.boolean(),
  active: z.boolean(),
});
export type ChecklistItemValues = z.infer<typeof checklistItemSchema>;

/** The organisation's details printed on purchase orders. */
export const poDetailsSchema = z.object({
  orgAddress: maxText(500),
  invoiceTo: maxText(500),
  gstNo: z.string().refine((v) => !v.trim() || /^[0-9A-Z]{15}$/.test(v.trim().toUpperCase()), "A GST number is 15 letters and digits."),
  deliveryPhone: z.string().refine((v) => !v.trim() || /^[+0-9 ()-]{3,20}$/.test(v.trim()), "Enter the phone number with digits, spaces and + ( ) - only."),
});
export type PoDetailsValues = z.infer<typeof poDetailsSchema>;

/** One approval step (Admins): its name, who approves, and the amounts it covers. */
export const approvalStepSchema = z
  .object({
    label: requiredText('Name the step, e.g. "Accounts".', 80),
    approverKind: z.enum(["department_head", "role"]),
    roles: z.array(z.string()).max(20),
    amountFrom: z.string(),
    amountTo: z.string(),
  })
  .superRefine((v, ctx) => {
    if (v.approverKind === "role" && v.roles.length === 0) ctx.addIssue({ code: "custom", path: ["roles"], message: "Choose at least one role that approves this step." });
    const from = parseAmount(v.amountFrom);
    const to = parseAmount(v.amountTo);
    if (from === "bad") ctx.addIssue({ code: "custom", path: ["amountFrom"], message: "Enter the amount as a number, for example 1,00,000." });
    if (to === "bad") ctx.addIssue({ code: "custom", path: ["amountTo"], message: "Enter the amount as a number, for example 1,00,000." });
    else if (to === 0) ctx.addIssue({ code: "custom", path: ["amountTo"], message: '"Up to" must be more than 0, or left blank.' });
    else if (typeof from === "number" && typeof to === "number" && from >= to) ctx.addIssue({ code: "custom", path: ["amountTo"], message: '"Up to" must be more than "above".' });
  });
export type ApprovalStepValues = z.infer<typeof approvalStepSchema>;

const wholeIn = (min: number, max: number, message: string) =>
  z.string().refine((v) => /^\d{1,3}$/.test(v.trim()) && Number(v) >= min && Number(v) <= max, message);
const codeText = (max: number, label: string, example: string) =>
  z
    .string()
    .refine((v) => v.trim().length <= max, `Keep the ${label} under ${max} characters.`)
    .refine((v) => !v.trim() || /^[A-Za-z0-9]+(-[A-Za-z0-9]+)*$/.test(v.trim()), `The ${label}: letters, digits and single hyphens, e.g. ${example}.`);

/** The procurement rules (Admins): quotations, reminders, purchase-order numbers and text. */
export const procurementRulesSchema = z.object({
  minQuotes: wholeIn(1, 10, "Minimum quotations: 1 to 10."),
  reminderDays: wholeIn(0, 30, "Reminder days: 0 (none) to 30."),
  onePerPerson: z.boolean(),
  includesTax: z.boolean(),
  poPrefix: codeText(40, "number prefix", "SOMSQP-PRO-01-FL5-PO"),
  poEnding: codeText(20, "number ending", "v1"),
  poAddress: maxText(500, "Keep the address under 500 characters."),
  poTerms: maxText(5000, "Keep the terms under 5,000 characters."),
  poCopies: z.array(z.string()).max(20, "Up to 20 people."),
});
export type ProcurementRulesValues = z.infer<typeof procurementRulesSchema>;

/** "Add to inventory", one item at a time: each item not left for later
 *  needs its place and, for a new item, its name and required extra fields
 *  (pickProblem, unit-tested). addReceiptToInventory checks again with the
 *  sub-category's fields from the database. */
export const inventoryPicksSchema = (lists: InventoryLists) =>
  z
    .object({
      picks: z.array(
        z.object({
          categoryId: z.string(),
          subCategoryId: z.string(),
          spareId: z.string(),
          newName: maxText(120, "Keep the name under 120 characters."),
          spec: z.record(z.string(), z.string()),
          later: z.boolean(),
        }),
      ),
    })
    .superRefine((v, ctx) => {
      v.picks.forEach((p, i) => {
        const problem = p.later ? null : pickProblem(p, lists);
        if (problem) ctx.addIssue({ code: "custom", path: ["picks", i], message: problem });
      });
    });
export type InventoryPicksValues = z.infer<ReturnType<typeof inventoryPicksSchema>>;

/** Change a draft purchase order: deliver by, deliver to, terms, notes. */
export const poChangeSchema = z.object({
  deliverBy: optionalDisplayDate("Enter the delivery date as DD-MM-YYYY."),
  address: maxText(500, "Keep the address under 500 characters."),
  terms: maxText(5000, "Keep the terms under 5,000 characters."),
  notes: maxText(2000, "Keep the notes under 2,000 characters."),
});
export type PoChangeValues = z.infer<typeof poChangeSchema>;

/** Who the purchase order was sent to. */
export const poSentSchema = z.object({
  sentTo: requiredText("Say who it was sent to, e.g. the vendor's email.", 300),
});
export type PoSentValues = z.infer<typeof poSentSchema>;

/** Approve, send back or reject: remarks are needed for the last two. */
export const decisionSchema = z
  .object({
    decision: z.enum(["approve", "send_back", "reject"]),
    remarks: maxText(1000, "Keep the remarks under 1,000 characters."),
  })
  .superRefine((v, ctx) => {
    if (v.decision !== "approve" && !v.remarks.trim()) ctx.addIssue({ code: "custom", path: ["remarks"], message: "Say why, so they know what to change." });
  });
export type DecisionValues = z.infer<typeof decisionSchema>;

/** The HOD changes items before approving the need: each item must still be
 *  sound (itemProblemText), something must change, and the reason is needed. */
export const needChangeSchema = (items: readonly { id: string; quantity: number; description: string; specs: string | null; itemType: string }[], requesterName: string) =>
  z
    .object({
      drafts: z.array(z.object({ quantity: z.string(), description: z.string(), specs: z.string() })),
      reason: maxText(1000, "Keep the reason under 1,000 characters."),
    })
    .superRefine((v, ctx) => {
      let changed = 0;
      items.forEach((item, i) => {
        const d = v.drafts[i];
        if (!d) return;
        const problem = itemProblemText(item, d);
        if (problem) ctx.addIssue({ code: "custom", path: ["drafts", i, "quantity"], message: problem });
        if (itemChange(item, d)) changed += 1;
      });
      if (changed === 0) ctx.addIssue({ code: "custom", path: ["reason"], message: "Change something first, or approve it as it is." });
      else if (!v.reason.trim()) ctx.addIssue({ code: "custom", path: ["reason"], message: `Say why, so ${requesterName} knows.` });
    });
export type NeedChangeValues = z.infer<ReturnType<typeof needChangeSchema>>;

/** The requester checks a vendor's finished service: "Work done" (remarks
 *  and a rating optional) or "Not satisfactory" (say what is wrong). */
export const checkWorkSchema = z
  .object({
    decision: z.enum(["done", "not_satisfactory"]),
    remarks: maxText(1000, "Keep the remarks under 1,000 characters."),
    rating: z.number().int().min(1).max(5).nullable(),
  })
  .superRefine((v, ctx) => {
    if (v.decision === "not_satisfactory" && !v.remarks.trim()) ctx.addIssue({ code: "custom", path: ["remarks"], message: "Say what is wrong." });
  });
export type CheckWorkValues = z.infer<typeof checkWorkSchema>;
