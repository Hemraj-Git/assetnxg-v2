import { addDays, daysBetween, formatDate, parseDisplayDate } from "@/lib/dates";
import { addInterval, latestFirstDue } from "@/lib/schedules";
import type { RepeatInterval } from "@/lib/templates";

// Rules the Add asset wizard checks as the Admin types (owner, 10-12-2026),
// before anything is saved. The server and the database check them again.

/** A date typed on screen (DD-MM-YYYY) as ISO, "" when empty, null when it
 *  isn't a real date. */
function read(typed: string): string | "" | null {
  const t = typed.trim();
  if (!t) return "";
  return parseDisplayDate(t);
}

/** Purchase and installation dates: real dates, not in the future, and the
 *  installation on or after the purchase. Field name → problem. */
export function purchaseDateProblems(purchase: string, installation: string, today: string): { purchase_date?: string; installation_date?: string } {
  const out: { purchase_date?: string; installation_date?: string } = {};
  const p = read(purchase);
  const i = read(installation);
  if (p === null) out.purchase_date = "Enter the date as DD-MM-YYYY.";
  else if (p && daysBetween(today, p) > 0) out.purchase_date = "The purchase date can't be after today.";
  if (i === null) out.installation_date = "Enter the date as DD-MM-YYYY.";
  else if (i && daysBetween(today, i) > 0) out.installation_date = "The installation date can't be after today.";
  else if (i && p && daysBetween(p, i) < 0) out.installation_date = `It can't be before the purchase date (${formatDate(p)}).`;
  return out;
}

// ───────────── Warranty length ─────────────

export type CoverLength = "6m" | "1y" | "2y" | "3y" | "custom";
export const COVER_LENGTHS: readonly { value: CoverLength; label: string }[] = [
  { value: "6m", label: "6 months" },
  { value: "1y", label: "1 year" },
  { value: "2y", label: "2 years" },
  { value: "3y", label: "3 years" },
  { value: "custom", label: "Custom" },
];
const LENGTH_MONTHS: Record<Exclude<CoverLength, "custom">, number> = { "6m": 6, "1y": 12, "2y": 24, "3y": 36 };

/** Months in a chosen length; custom is a whole number of months or years
 *  (1–600 months). Null when the custom value isn't usable. */
export function coverMonths(length: CoverLength, customCount: string, customUnit: "months" | "years"): number | null {
  if (length !== "custom") return LENGTH_MONTHS[length];
  if (!/^\d{1,3}$/.test(customCount.trim())) return null;
  const n = Number(customCount.trim()) * (customUnit === "years" ? 12 : 1);
  return n >= 1 && n <= 600 ? n : null;
}

/** ISO date ± whole months, clamped to the month's last day. */
export function addMonths(iso: string, months: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return `${ny}-${String(nm).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
}

/** The last day of cover: a 1-year warranty from 01-01-2026 ends on
 *  31-12-2026 (start + length − 1 day). ISO in and out. */
export function coverEnd(startIso: string, months: number): string {
  return addDays(addMonths(startIso, months), -1);
}

/** Start and end of a warranty (or extended warranty) as typed: field name →
 *  problem. `after` (ISO) is a day it must start after, e.g. the warranty's
 *  end for the extended warranty. */
export function coverProblems(
  startsOn: string,
  endsOn: string,
  after?: string | null,
): { startsOn?: string; endsOn?: string } {
  const out: { startsOn?: string; endsOn?: string } = {};
  const s = read(startsOn);
  const e = read(endsOn);
  if (s === "") out.startsOn = "Enter the start date.";
  else if (s === null) out.startsOn = "Enter the date as DD-MM-YYYY.";
  else if (after && daysBetween(after, s) <= 0) out.startsOn = `It must start after the warranty ends (${formatDate(after)}).`;
  if (e === "") out.endsOn = "Enter the end date.";
  else if (e === null) out.endsOn = "Enter the date as DD-MM-YYYY.";
  else if (s && daysBetween(s, e) < 0) out.endsOn = "It can't end before it starts.";
  return out;
}

// ───────────── First due dates ─────────────

export type FirstDueMode = "installation" | "today" | "custom";

/** The next day in the installation's cycle that hasn't passed: installed
 *  01-12, monthly, today 10-12 → 01-01. Null without an installation date
 *  or when that day is more than 2 years ahead (the database's limit). */
export function dueFromInstallation(installationIso: string | null, repeats: RepeatInterval, today: string): string | null {
  if (!installationIso) return null;
  let due = installationIso;
  // One interval at a time from the installation (at most 2 years of weeks
  // past today, then it gives up), never on the installation day itself.
  for (let i = 0; i < 2000; i++) {
    due = nthInterval(installationIso, repeats, i + 1);
    if (daysBetween(today, due) >= 0) break;
  }
  if (daysBetween(today, due) < 0 || daysBetween(due, latestFirstDue(today)) < 0) return null;
  return due;
}

/** The installation day + n intervals, counted from the installation (so a
 *  31st doesn't drift to the 28th after February). */
function nthInterval(iso: string, repeats: RepeatInterval, n: number): string {
  if (repeats === "weekly") return addDays(iso, 7 * n);
  const months: Record<Exclude<RepeatInterval, "weekly">, number> = { monthly: 1, quarterly: 3, half_yearly: 6, annually: 12 };
  return addMonths(iso, months[repeats] * n);
}

/** "From today": today + one interval (owner, 10-12-2026). */
export function dueFromToday(today: string, repeats: RepeatInterval): string {
  return addInterval(today, repeats);
}

/** The first due date a choice gives (ISO), or null when it can't be used. */
export function firstDueFor(
  mode: FirstDueMode,
  opts: { installationIso: string | null; repeats: RepeatInterval; today: string; custom: string },
): string | null {
  if (mode === "installation") return dueFromInstallation(opts.installationIso, opts.repeats, opts.today);
  if (mode === "today") return dueFromToday(opts.today, opts.repeats);
  const c = read(opts.custom);
  return c ? c : null;
}

/** A custom first due date: a real date from today to 2 years ahead. */
export function customDueProblem(typed: string, today: string): string | null {
  const c = read(typed);
  if (c === "") return "Enter the first due date.";
  if (c === null) return "Enter the date as DD-MM-YYYY.";
  if (daysBetween(today, c) < 0) return "It can't be before today.";
  if (daysBetween(c, latestFirstDue(today)) < 0) return `It must be within 2 years (by ${formatDate(latestFirstDue(today))}).`;
  return null;
}
