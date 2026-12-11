import { z } from "zod";
import { inspectionProblems, type Checkpoint, type CheckpointAnswer } from "@/lib/field-inspections";
import { checkInPurpose } from "@/lib/field-scan";

// The phone's room check-in and inspection: the same rules in the screens
// and in their actions (the database checks again).

/** Why someone is in the room: a choice, and the details ("Other" needs them). */
export const checkInSchema = z
  .object({ choice: z.string(), details: z.string() })
  .superRefine((v, ctx) => {
    const r = checkInPurpose(v.choice, v.details);
    if (!r.purpose) ctx.addIssue({ code: "custom", path: [v.choice ? "details" : "choice"], message: r.problem ?? "Choose why you are here." });
  });
export type CheckInValues = z.infer<typeof checkInSchema>;

/** What the inspection screen knows besides the values: its checklist and photos. */
export type FieldInspectionContext = { items: Checkpoint[]; photos: Record<string, boolean>; startPhoto: boolean; endPhoto: boolean; uploading: number; failed: number };

/** Submitting an inspection: every checkpoint answered, fails explained,
 *  the photos taken (inspectionProblems, unit-tested). */
export const fieldInspectionSchema = (ctx: () => FieldInspectionContext) =>
  z
    .object({
      answers: z.record(z.string(), z.object({ value: z.enum(["pass", "fail", "na"]).optional(), remarks: z.string().optional() })),
      remarks: z.string().refine((v) => v.length <= 2000, "Keep the remarks under 2,000 characters."),
    })
    .superRefine((v, c) => {
      for (const p of inspectionProblems({ ...ctx(), answers: v.answers as Record<string, CheckpointAnswer> })) {
        c.addIssue({ code: "custom", path: [p.field], message: p.message });
      }
    });
export type FieldInspectionValues = z.infer<ReturnType<typeof fieldInspectionSchema>>;
