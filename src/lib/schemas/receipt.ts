import { z } from "zod";
import { daysBetween } from "@/lib/dates";
import { displayDate, isoOf, maxText, optionalDisplayDate, requiredText } from "./common";

// Goods received against a purchase order: the same rules in the form and in
// saveReceipt; save_goods_receipt checks again (and what is still due).

const QTY = /^\d{1,9}(\.\d{1,2})?$/;
const num = (s: string) => (s.trim() ? Number(s.trim()) : 0);

export const receiptLine = z.object({
  poItemId: z.string(),
  received: z.string(),
  accepted: z.string(),
  rejected: z.string(),
  /** Required when anything is rejected: why. */
  condition: maxText(500, "Keep it under 500 characters."),
  isEquipment: z.boolean(),
  /** DD-MM-YYYY, or blank. */
  warrantyUntil: optionalDisplayDate("Enter the warranty date as DD-MM-YYYY."),
});
export type ReceiptLineValues = z.infer<typeof receiptLine>;

/** `due`: what is still due on each line, when the form knows it. */
export const receiptSchema = (due?: readonly number[]) =>
  z
    .object({
      receivedOn: displayDate("Enter the day the goods arrived.", "Enter the date the goods arrived as DD-MM-YYYY."),
      deliveryNoteNo: requiredText("Enter the delivery note (challan) number.", 80),
      notes: maxText(2000, "Keep the notes under 2,000 characters."),
      lines: z.array(receiptLine).max(500),
    })
    .superRefine((v, ctx) => {
      const on = isoOf(v.receivedOn);
      let any = false;
      v.lines.forEach((l, i) => {
        const at = (field: keyof ReceiptLineValues, message: string) => ctx.addIssue({ code: "custom", path: ["lines", i, field], message });
        if ([l.received, l.accepted, l.rejected].some((q) => q.trim() && !QTY.test(q.trim()))) {
          at("received", "Enter the quantities as numbers (up to 2 decimals).");
          return;
        }
        const rec = num(l.received);
        const acc = num(l.accepted);
        const rej = num(l.rejected);
        if (rec > 0) any = true;
        if (l.isEquipment && ![rec, acc, rej].every(Number.isInteger)) at("received", "Assets are counted in whole units.");
        if (Math.round((acc + rej - rec) * 100) !== 0) at("accepted", "Accepted and rejected must add up to what was received.");
        else if (due?.[i] !== undefined && acc > due[i]) at("accepted", `More accepted than is still due (${due[i]}).`);
        if (rej > 0 && !l.condition.trim()) at("condition", "Say why some were rejected.");
        const w = isoOf(l.warrantyUntil);
        if (w && on && daysBetween(on, w) < 0) at("warrantyUntil", "The warranty ends before the goods arrived.");
      });
      if (!any) ctx.addIssue({ code: "custom", path: ["lines"], message: "Enter what was received on at least one line." });
    });
export type ReceiptValues = z.infer<ReturnType<typeof receiptSchema>>;

/** Issue goods to the requester: how many of each (up to what is in the
 *  inventory and not yet issued, when the form knows it), and a note. */
export const issueSchema = (left?: readonly number[]) =>
  z
    .object({
      lines: z.array(z.object({ requisitionItemId: z.string(), quantity: z.string() })).max(500),
      note: maxText(500, "Keep the note under 500 characters."),
    })
    .superRefine((v, ctx) => {
      let any = false;
      v.lines.forEach((l, i) => {
        const q = l.quantity.trim();
        if (!q) return;
        if (!/^\d{1,6}(\.\d{1,2})?$/.test(q)) {
          ctx.addIssue({ code: "custom", path: ["lines", i, "quantity"], message: "Enter how many, as numbers (up to 2 decimals)." });
          return;
        }
        if (Number(q) > 0) any = true;
        if (left?.[i] !== undefined && Number(q) > left[i]) ctx.addIssue({ code: "custom", path: ["lines", i, "quantity"], message: `Up to ${left[i]}.` });
      });
      if (!any) ctx.addIssue({ code: "custom", path: ["lines"], message: "Enter how many you are giving on at least one item." });
    });
export type IssueValues = z.infer<ReturnType<typeof issueSchema>>;
