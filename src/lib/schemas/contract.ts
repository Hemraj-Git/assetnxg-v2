import { z } from "zod";
import { CONTRACT_KINDS, needsVendor, parseReminderDays, type ContractKind } from "@/lib/contracts";
import { displayDate, endsBefore, maxText } from "./common";

// Warranty and AMC contracts (Admins; also made by the asset wizard): the
// same rules in the dialog and in saveContract; the database checks again
// (and refuses an asset in two overlapping contracts).

export const contractSchema = z
  .object({
    kind: z.enum(CONTRACT_KINDS as readonly [ContractKind, ...ContractKind[]], { error: "Choose what kind of contract it is." }),
    vendorId: z.string(),
    startsOn: displayDate("Enter the start date.", "Enter the start date as DD-MM-YYYY."),
    endsOn: displayDate("Enter the end date.", "Enter the end date as DD-MM-YYYY."),
    contractNo: maxText(60, "Keep the contract number under 60 characters."),
    cost: z
      .string()
      .refine((v) => !v.trim() || (/^\d{1,12}(\.\d{1,2})?$/.test(v.replace(/,/g, "").trim())), "Enter the cost as a number, without the currency sign."),
    coverage: maxText(500, "Keep the coverage note under 500 characters."),
    assetIds: z.array(z.string()).min(1, "Choose at least one asset the contract covers.").max(2000, "A contract can cover up to 2,000 assets."),
    /** Not asked any more (owner, 10-12-2026); left out, a saved number stays. */
    visitsPerYear: z
      .string()
      .refine((v) => !v.trim() || (/^\d{1,3}$/.test(v.trim()) && Number(v) <= 365), "Enter the visits a year as a whole number.")
      .optional(),
  })
  .superRefine((v, ctx) => {
    if (needsVendor(v.kind) && !v.vendorId) ctx.addIssue({ code: "custom", path: ["vendorId"], message: "Choose the vendor who services the assets under this AMC." });
    if (endsBefore(v.startsOn, v.endsOn)) ctx.addIssue({ code: "custom", path: ["endsOn"], message: "The contract ends before it starts." });
  });
export type ContractValues = z.infer<typeof contractSchema>;

/** The days before the end when reminders go out. */
export const reminderDaysSchema = z.object({
  days: z.string().superRefine((v, ctx) => {
    const r = parseReminderDays(v);
    if ("error" in r) ctx.addIssue({ code: "custom", message: r.error });
  }),
});
export type ReminderDaysValues = z.infer<typeof reminderDaysSchema>;
