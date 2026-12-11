import { z } from "zod";
import { draftProblems, type SaveIntent } from "@/lib/field-jobs";
import type { WorkKind } from "@/lib/work-orders";

// A job on the phone (preventive, corrective, cleaning): what stops "Save
// as in progress" or "Complete" (draftProblems, unit-tested). The photos and
// the outside repairs aren't form values, so the form passes them; the
// database (field_save_job) checks the closing rules again.

export type FieldJobContext = {
  kind: WorkKind;
  startPhoto: string;
  completionPhoto: string;
  uploading: number;
  failed: number;
  stillOut: string | null;
  intent: SaveIntent;
};

export const fieldJobSchema = (ctx: () => FieldJobContext) =>
  z
    .object({
      doneBy: z.enum(["in_house", "vendor"]),
      responses: z.record(z.string(), z.object({ value: z.union([z.boolean(), z.string()]).optional(), remarks: z.string().optional(), photo: z.string().optional() })),
      remarks: z.string(),
      diagnosis: z.string(),
      solution: z.string(),
      parts: z.array(z.object({ name: z.string(), qty: z.number(), notes: z.string().optional() })),
      vendorId: z.string(),
      ticket: z.string(),
      engineer: z.string(),
      engineerPhone: z.string(),
      visitDate: z.string(),
      cost: z.string(),
      vendorRemarks: z.string(),
    })
    .superRefine((v, c) => {
      const k = ctx();
      for (const p of draftProblems({ ...k, doneBy: v.doneBy, vendorId: v.vendorId, vendorTicketNo: v.ticket, solution: v.solution }, k.intent)) {
        c.addIssue({ code: "custom", path: [p.field], message: p.message });
      }
    });
export type FieldJobValues = z.infer<ReturnType<typeof fieldJobSchema>>;

/** A part used on the job. */
export const partSchema = z.object({
  name: z.string().refine((v) => v.trim().length > 0, "Enter the part's name.").refine((v) => v.trim().length <= 120, "Keep the part's name under 120 characters."),
  qty: z.string().refine((v) => /^\d{1,3}$/.test(v.trim()) && Number(v) >= 1, "Enter how many, 1 to 999."),
  notes: z.string().refine((v) => v.trim().length <= 120, "Keep the note under 120 characters."),
});
export type PartValues = z.infer<typeof partSchema>;

/** A checklist step's note. */
export const stepNoteSchema = z.object({ text: z.string().refine((v) => v.length <= 500, "Keep the note under 500 characters.") });
export type StepNoteValues = z.infer<typeof stepNoteSchema>;

/** A vendor added by a technician (v1 0052); the office adds the rest later. */
export const fieldVendorSchema = z.object({
  name: z.string().refine((v) => v.trim().length > 0, "Enter the vendor's name.").refine((v) => v.trim().length <= 120, "Keep the name under 120 characters."),
  phone: z.string().refine((v) => v.trim().length > 0, "Enter a phone number.").refine((v) => v.trim().length <= 20, "Keep the phone number under 20 characters."),
  contact: z.string().refine((v) => v.trim().length <= 120, "Keep the contact name under 120 characters."),
});
export type FieldVendorValues = z.infer<typeof fieldVendorSchema>;
