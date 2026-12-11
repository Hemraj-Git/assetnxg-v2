import { z } from "zod";
import { daysBetween, parseDisplayDate } from "@/lib/dates";

// Zod pieces shared by the forms (React Hook Form, in the browser) and their
// Server Actions (which check again; the database checks last). Messages are
// plain words (CLAUDE.md) and show under the field they belong to.

/** Optional text, trimmed for the length check, at most `max` characters. */
export const maxText = (max: number, message = `Keep it under ${max.toLocaleString("en-IN")} characters.`) =>
  z.string().refine((v) => v.trim().length <= max, message);

/** Required text, trimmed, at most `max` characters. */
export const requiredText = (message: string, max = 200) =>
  z
    .string()
    .refine((v) => v.trim().length > 0, message)
    .refine((v) => v.trim().length <= max, `Keep it under ${max.toLocaleString("en-IN")} characters.`);

/** A date as typed on screen, DD-MM-YYYY; empty is allowed. */
export const optionalDisplayDate = (message = "Enter the date as DD-MM-YYYY.") =>
  z.string().refine((v) => !v.trim() || parseDisplayDate(v.trim()) !== null, message);

/** A date as typed on screen, DD-MM-YYYY; must be given. */
export const displayDate = (missing = "Enter the date.", bad = "Enter the date as DD-MM-YYYY.") =>
  z
    .string()
    .refine((v) => v.trim().length > 0, missing)
    .refine((v) => !v.trim() || parseDisplayDate(v.trim()) !== null, bad);

/** A whole number typed as text, 0 to `max`; empty is allowed. */
export const optionalWholeNumber = (max: number, message: string) =>
  z.string().refine((v) => !v.trim() || (/^\d{1,9}$/.test(v.trim()) && Number(v.trim()) <= max), message);

/** DD-MM-YYYY → YYYY-MM-DD, or null when empty or not a date. */
export const isoOf = (display: string): string | null => (display.trim() ? parseDisplayDate(display.trim()) : null);

/** True when both dates are given and `to` is before `from`. */
export const endsBefore = (fromDisplay: string, toDisplay: string): boolean => {
  const from = isoOf(fromDisplay);
  const to = isoOf(toDisplay);
  return Boolean(from && to && daysBetween(from, to) < 0);
};

/** The first problem's message, for a Server Action's one-line answer. */
export function firstIssue(error: z.ZodError, fallback = "Check the details."): string {
  return error.issues[0]?.message ?? fallback;
}

/** firstIssue, with the row named when the problem is in a list
 *  (e.g. { lines: "Line" } → "Line 2: …"). */
export function firstIssueIn(error: z.ZodError, rows: Record<string, string>, fallback = "Check the details."): string {
  const issue = error.issues[0];
  if (!issue) return fallback;
  const [list, index] = issue.path;
  const word = typeof list === "string" ? rows[list] : undefined;
  return word && typeof index === "number" ? `${word} ${index + 1}: ${issue.message}` : issue.message;
}

/** "Say why" (reject, send back, withdraw…): required or not, at most `max`. */
export const reasonSchema = (required: boolean, max = 500, missing = "Say why, for the record.") =>
  z.object({
    reason: z
      .string()
      .refine((v) => !required || v.trim().length > 0, missing)
      .refine((v) => v.length <= max, `Keep it under ${max.toLocaleString("en-IN")} characters.`),
  });
export type ReasonValues = z.infer<ReturnType<typeof reasonSchema>>;
