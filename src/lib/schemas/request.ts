import { z } from "zod";
import { SLA_PRIORITIES, type SlaPriority } from "@/lib/categories";
import { newRequestProblems } from "@/lib/field-requests";
import { parseSlaHour } from "@/lib/service-requests";
import { maxText, optionalDisplayDate, requiredText } from "./common";

// Service requests from the desk (Admins): the same rules in the dialogs and
// in their actions; the database locks the priority to the equipment and
// sets the SLA deadline.

/** Raise a request. \`roomHasEquipment\`: a maintenance request about a room
 *  with equipment names the equipment (the form knows the rooms). */
export const raiseRequestSchema = (roomHasEquipment?: (roomId: string) => boolean) =>
  z
    .object({
      kind: z.enum(["maintenance", "housekeeping"], { error: "Choose Maintenance or Housekeeping." }),
      buildingId: z.string(),
      roomId: z.string().refine((v) => v.length > 0, "Choose the room."),
      assetId: z.string(),
      priority: z.enum(SLA_PRIORITIES as readonly [SlaPriority, ...SlaPriority[]]),
      title: maxText(160, "Keep the title under 160 characters."),
      description: requiredText("Describe the problem.", 2000),
    })
    .superRefine((v, ctx) => {
      if (v.kind === "maintenance" && v.roomId && !v.assetId && roomHasEquipment?.(v.roomId)) {
        ctx.addIssue({ code: "custom", path: ["assetId"], message: "Choose the equipment." });
      }
    });
export type RaiseRequestValues = z.infer<ReturnType<typeof raiseRequestSchema>>;

/** Make the request's job: who, by when, instructions. */
export const makeJobSchema = z.object({
  assignedTo: z.string(),
  dueOn: optionalDisplayDate("Enter the due date as DD-MM-YYYY."),
  instructions: maxText(2000, "Keep the instructions under 2,000 characters."),
});
export type MakeJobValues = z.infer<typeof makeJobSchema>;

const LABEL: Record<SlaPriority, string> = { critical: "Critical", high: "High", medium: "Medium", low: "Low" };

/** SLA hours per priority. */
export const slaHoursSchema = z
  .object({ critical: z.string(), high: z.string(), medium: z.string(), low: z.string() })
  .superRefine((v, ctx) => {
    for (const p of ["critical", "high", "medium", "low"] as const) {
      const n = parseSlaHour(v[p], LABEL[p]);
      if (typeof n !== "number") ctx.addIssue({ code: "custom", path: [p], message: n.error });
    }
  });
export type SlaHoursValues = z.infer<typeof slaHoursSchema>;

/** "Report a problem" (desk and phone, raiseFieldRequest): the room; for
 *  maintenance in a room with equipment, which equipment; what is wrong;
 *  photos finished uploading (newRequestProblems). The form passes what it
 *  knows about the room and the photos. */
export const fieldRequestSchema = (known: () => { roomHasEquipment: boolean; uploading: number; failed: number } = () => ({ roomHasEquipment: false, uploading: 0, failed: 0 })) =>
  z
    .object({
      kind: z.enum(["maintenance", "housekeeping"], { error: "Choose Maintenance or Housekeeping." }),
      roomId: z.string(),
      assetId: z.string(),
      priority: z.enum(SLA_PRIORITIES as readonly [SlaPriority, ...SlaPriority[]]),
      title: maxText(160, "Keep the title under 160 characters."),
      description: maxText(2000, "Keep the description under 2,000 characters."),
    })
    .superRefine((v, ctx) => {
      for (const p of newRequestProblems({ ...v, ...known() })) {
        ctx.addIssue({ code: "custom", path: p.field === "photos" ? ["root", "photos"] : [p.field], message: p.message });
      }
    });
export type FieldRequestValues = z.infer<ReturnType<typeof fieldRequestSchema>>;
