import { z } from "zod";
import { displayDate, endsBefore, maxText } from "./common";

// Outside repairs from the desk (Admins): the same rules in the dialogs and
// in their actions; the database checks the job and the dates again.

const cost = z
  .string()
  .refine((v) => !v.trim() || /^\d{1,12}(\.\d{1,2})?$/.test(v.replace(/,/g, "").trim()), "Enter the cost as a number, like 3200 or 3200.50.");
const ref = maxText(60, "Keep reference numbers under 60 characters.");

/** Send a part or the whole asset to a vendor's workshop. */
export const sendRepairSchema = z
  .object({
    workOrderId: z.string().refine((v) => v.length > 0, "Choose the job it is sent from."),
    scope: z.enum(["component", "complete_asset"]),
    componentName: maxText(120, "Keep the part's name under 120 characters."),
    fault: maxText(1000, "Keep the fault under 1,000 characters."),
    vendorId: z.string().refine((v) => v.length > 0, "Choose the vendor it went to."),
    sentBy: z.enum(["technician", "vendor"]),
    sentOn: displayDate("Enter the sent date.", "Enter the sent date as DD-MM-YYYY."),
    expectedBackOn: displayDate("Enter the expected return date.", "Enter the expected return date as DD-MM-YYYY."),
    dispatchRef: ref,
    vendorRef: ref,
    estimatedCost: cost,
  })
  .superRefine((v, ctx) => {
    if (v.scope === "component" && !v.componentName.trim()) ctx.addIssue({ code: "custom", path: ["componentName"], message: "Name the part that was sent." });
    if (endsBefore(v.sentOn, v.expectedBackOn)) ctx.addIssue({ code: "custom", path: ["expectedBackOn"], message: "It can't be expected back before it was sent." });
  });
export type SendRepairValues = z.infer<typeof sendRepairSchema>;

/** While it's out: the expected date, reference numbers, the estimate. */
export const editRepairSchema = z.object({
  expectedBackOn: displayDate("Enter the expected return date.", "Enter the expected return date as DD-MM-YYYY."),
  dispatchRef: ref,
  vendorRef: ref,
  estimatedCost: cost,
});
export type EditRepairValues = z.infer<typeof editRepairSchema>;

/** It came back: date, outcome, actual cost and remarks. */
export const returnRepairSchema = z.object({
  returnedOn: displayDate("Enter the date it came back.", "Enter the date it came back as DD-MM-YYYY."),
  outcome: z.enum(["", "repaired", "replaced", "not_repairable"]).refine((v): boolean => v !== "", "Choose the outcome."),
  actualCost: cost,
  vendorRef: ref,
  returnRemarks: maxText(1000, "Keep the remarks under 1,000 characters."),
});
export type ReturnRepairValues = z.infer<typeof returnRepairSchema>;

/** Only the expected date (the phone's "Change expected date"). */
export const expectedBackSchema = editRepairSchema.pick({ expectedBackOn: true });
export type ExpectedBackValues = z.infer<typeof expectedBackSchema>;
