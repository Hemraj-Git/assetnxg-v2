import { z } from "zod";
import { SLA_PRIORITIES, type SlaPriority } from "@/lib/categories";
import { parseDisplayDate } from "@/lib/dates";
import { firstDueProblem } from "@/lib/schedules";
import { parseParts } from "@/lib/work-orders";
import { displayDate, maxText, requiredText } from "./common";

// Work orders from the desk (Admins): the same rules in the dialogs and in
// their actions; the database checks the status flow and closing rules.

const details = {
  title: requiredText("Give the job a short title.", 160),
  priority: z.enum(SLA_PRIORITIES as readonly [SlaPriority, ...SlaPriority[]], { error: "Choose a priority." }),
  dueOn: displayDate("Enter the due date.", "Enter the due date as DD-MM-YYYY."),
  issueLogged: maxText(2000, "Keep the description under 2,000 characters."),
  instructions: maxText(2000, "Keep the instructions under 2,000 characters."),
};

/** Create a job: about an asset, or a room (housekeeping: always a room). */
export const createWorkSchema = z
  .object({
    kind: z.enum(["corrective", "preventive", "housekeeping"]),
    ...details,
    assetId: z.string(),
    buildingId: z.string(),
    roomId: z.string(),
    assignedTo: z.string(),
    templateId: z.string(),
  })
  .superRefine((v, ctx) => {
    if (v.kind === "housekeeping" && !v.roomId) ctx.addIssue({ code: "custom", path: ["roomId"], message: "Choose the room to clean." });
    else if (v.kind !== "housekeeping" && !v.assetId && !v.roomId) ctx.addIssue({ code: "custom", path: ["assetId"], message: "Choose the asset, or the room if it isn't about one asset." });
  });
export type CreateWorkValues = z.infer<typeof createWorkSchema>;

/** Title, priority, due date and the office's notes. */
export const editWorkSchema = z.object(details);
export type EditWorkValues = z.infer<typeof editWorkSchema>;

/** Corrective: "Log breakdown resolution". */
export const resolveSchema = z.object({
  diagnosis: maxText(2000, "Keep each note under 2,000 characters."),
  solution: requiredText("Say what was done to fix it.", 2000),
  parts: z.string().superRefine((v, ctx) => {
    const r = parseParts(v);
    if ("error" in r) ctx.addIssue({ code: "custom", message: r.error });
  }),
});
export type ResolveValues = z.infer<typeof resolveSchema>;

/** Assign or reassign. */
export const assignSchema = z.object({ assignedTo: z.string().refine((v) => v.length > 0, "Choose someone from the list.") });
export type AssignValues = z.infer<typeof assignSchema>;

/** Start PM schedules: the checklist, the assets ticked, the first due date
 *  (today, the suggested date, or one picked within the allowed window). */
export const startScheduleSchema = (todayIso: string) =>
  z
    .object({
      templateId: z.string(),
      assetIds: z.array(z.string()).min(1, "Tick at least one asset."),
      when: z.enum(["today", "suggested", "pick"]),
      picked: z.string(),
    })
    .superRefine((v, ctx) => {
      if (v.when !== "pick") return;
      const iso = parseDisplayDate(v.picked.trim());
      const problem = iso ? firstDueProblem(iso, todayIso) : "Enter the date as DD-MM-YYYY.";
      if (problem) ctx.addIssue({ code: "custom", path: ["picked"], message: problem });
    });
export type StartScheduleValues = z.infer<ReturnType<typeof startScheduleSchema>>;
