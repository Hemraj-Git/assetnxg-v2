import { z } from "zod";
import { designationNameProblem, parseDesignationChoice } from "@/app/admin/people/people-table";
import { daysBetween } from "@/lib/dates";
import { displayDate, isoOf, maxText, requiredText } from "./common";

// People & departments (Admins): the same rules in the dialogs and in their
// actions; the database checks again (and keeps an Admin, refuses loops).

const phone = z
  .string()
  .refine((v) => v.trim().length <= 20, "Keep the phone number under 20 characters.")
  .refine((v) => /^[+\d\s()-]*$/.test(v.trim()), "Use digits, spaces and + ( ) - only.");

/** Designation (one from the list, none, or a new one typed in), department, roles. */
const placement = {
  designationId: z.string(),
  newDesignation: z.string(),
  departmentId: z.string(),
  roles: z.array(z.string()),
};

function checkDesignation(v: { designationId: string; newDesignation: string }, ctx: z.RefinementCtx) {
  const r = parseDesignationChoice(v.designationId, v.newDesignation);
  if ("error" in r) ctx.addIssue({ code: "custom", path: [v.designationId === "new" ? "newDesignation" : "designationId"], message: r.error });
}

/** Add a person. */
export const inviteSchema = z
  .object({
    email: z.string().refine((v) => z.email().safeParse(v.trim().toLowerCase()).success, "Enter a valid email address."),
    fullName: requiredText("Enter the person's name.", 120),
    phone,
    ...placement,
  })
  .superRefine((v, ctx) => {
    checkDesignation(v, ctx);
    if (v.roles.length === 0) ctx.addIssue({ code: "custom", path: ["roles"], message: "Choose at least one role." });
  });
export type InviteValues = z.infer<typeof inviteSchema>;

/** Change someone's designation, department and roles (your own roles stay). */
export const editPersonSchema = (isMe: boolean) =>
  z.object(placement).superRefine((v, ctx) => {
    checkDesignation(v, ctx);
    if (!isMe && v.roles.length === 0) ctx.addIssue({ code: "custom", path: ["roles"], message: "Choose at least one role." });
  });
export type EditPersonValues = z.infer<ReturnType<typeof editPersonSchema>>;

/** Someone approves in this person's place between two dates (06 §B).
 *  `todayIso`: the last day can't have passed. */
export const standInSchema = (todayIso?: string) =>
  z
    .object({
      toUserId: z.string().refine((v) => v.length > 0, "Choose who stands in."),
      startsOn: displayDate("Enter the first day.", "Enter the first day as DD-MM-YYYY."),
      endsOn: displayDate("Enter the last day.", "Enter the last day as DD-MM-YYYY."),
      reason: maxText(200, "Keep the reason under 200 characters."),
    })
    .superRefine((v, ctx) => {
      const a = isoOf(v.startsOn);
      const b = isoOf(v.endsOn);
      if (!a || !b) return;
      if (daysBetween(a, b) < 0) ctx.addIssue({ code: "custom", path: ["endsOn"], message: "The last day is before the first day." });
      else if (daysBetween(a, b) > 366) ctx.addIssue({ code: "custom", path: ["endsOn"], message: "A stand-in can cover up to a year. Choose a shorter period." });
      else if (todayIso && daysBetween(todayIso, b) < 0) ctx.addIssue({ code: "custom", path: ["endsOn"], message: "The last day has already passed." });
    });
export type StandInValues = z.infer<ReturnType<typeof standInSchema>>;

export const designationSchema = z.object({
  name: z.string().superRefine((v, ctx) => {
    const p = designationNameProblem(v);
    if (p) ctx.addIssue({ code: "custom", message: p });
  }),
});
export type DesignationValues = z.infer<typeof designationSchema>;

export const departmentSchema = z.object({
  name: requiredText("Enter the department's name.", 80),
  description: maxText(500, "Keep the description under 500 characters."),
  parentId: z.string(),
  headUserId: z.string(),
});
export type DepartmentValues = z.infer<typeof departmentSchema>;

/** Make someone the head of a department. */
export const headSchema = z.object({ departmentId: z.string().refine((v) => v.length > 0, "Choose a department.") });
export type HeadValues = z.infer<typeof headSchema>;
