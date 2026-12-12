import { z } from "zod";
import { displayDate, maxText } from "./common";

// Inspections from the desk (Admins): the same rules in the dialogs and in
// their actions; the database works out the result and the corrective job.

export const createInspectionSchema = z
  .object({
    templateId: z.string().refine((v) => v.length > 0, "Choose the inspection checklist."),
    assetId: z.string(),
    buildingId: z.string(),
    roomId: z.string(),
    dueOn: displayDate("Enter the due date.", "Enter the due date as DD-MM-YYYY."),
    assignedTo: z.string(),
    title: maxText(160, "Keep the title under 160 characters."),
    instructions: maxText(2000, "Keep the instructions under 2,000 characters."),
  })
  .superRefine((v, ctx) => {
    if (!v.assetId && !v.roomId) ctx.addIssue({ code: "custom", path: ["assetId"], message: "Choose the asset, or the room if it isn't about one asset." });
  });
export type CreateInspectionValues = z.infer<typeof createInspectionSchema>;

export const assignInspectionSchema = z.object({
  assignedTo: z.string().refine((v) => v.length > 0, "Choose someone from the list."),
  instructions: maxText(2000, "Keep the instructions under 2,000 characters."),
});
export type AssignInspectionValues = z.infer<typeof assignInspectionSchema>;

/** Each checkpoint's answer and "What is wrong", and the overall remarks.
 *  Whether every checkpoint is done (inspectionGap) is checked on Submit. */
export const conductSchema = z.object({
  answers: z.record(
    z.string(),
    z.object({
      value: z.enum(["", "pass", "fail", "na"]),
      remarks: maxText(500, "Keep each note under 500 characters."),
    }),
  ),
  remarks: maxText(2000, "Keep the remarks under 2,000 characters."),
});
export type ConductValues = z.infer<typeof conductSchema>;
