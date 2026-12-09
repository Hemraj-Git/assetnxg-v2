import { addDays, daysBetween } from "@/lib/dates";
import type { Database } from "@/lib/supabase/database.types";
import type { RepeatInterval } from "@/lib/templates";

// Work orders (02 "Work orders"; 03 §1, §3, §4, §6). The database numbers
// jobs, checks the status flow, the "Can start from" window and closing
// rules; these helpers explain the same on screen.

export type WorkKind = Database["public"]["Enums"]["work_kind"];
export type WorkStatus = Database["public"]["Enums"]["work_status"];
export type WorkSource = Database["public"]["Enums"]["work_source"];
export type DoneBy = Database["public"]["Enums"]["done_by"];

export const WORK_KINDS = ["preventive", "corrective", "housekeeping"] as const satisfies readonly WorkKind[];
export const WORK_STATUSES = ["scheduled", "in_progress", "completed", "cancelled"] as const satisfies readonly WorkStatus[];

export const WORK_KIND_LABEL: Record<WorkKind, string> = {
  preventive: "Preventive",
  corrective: "Corrective",
  housekeeping: "Housekeeping",
};

export const WORK_STATUS_LABEL: Record<WorkStatus, string> = {
  scheduled: "Scheduled",
  in_progress: "In progress",
  completed: "Completed",
  cancelled: "Cancelled",
};

/** "Came from" (plain words, CLAUDE.md). */
export const WORK_SOURCE_LABEL: Record<WorkSource, string> = {
  scheduled: "Schedule",
  service_request: "Service request",
  failed_inspection: "Failed inspection",
  routine: "Desk",
};

/** "Done by". */
export const DONE_BY_LABEL: Record<DoneBy, string> = { in_house: "In-house", vendor: "Vendor" };

/** Which module a kind of job needs. */
export const WORK_MODULE: Record<WorkKind, "maintenance" | "housekeeping"> = {
  preventive: "maintenance",
  corrective: "maintenance",
  housekeeping: "housekeeping",
};

export const kindsFor = (modules: readonly string[]): WorkKind[] =>
  WORK_KINDS.filter((k) => modules.includes(WORK_MODULE[k]));

/** A job has no number until someone is assigned. */
export const PENDING_ASSIGNMENT = "Pending Assignment";
export const displayCode = (code: string | null) => code ?? PENDING_ASSIGNMENT;

export const isOpen = (status: WorkStatus) => status === "scheduled" || status === "in_progress";

/** Due date past and not completed or cancelled (03 §4). */
export function isOverdue(dueOn: string | null, status: WorkStatus, today: string): boolean {
  return Boolean(dueOn) && isOpen(status) && daysBetween(today, dueOn as string) < 0;
}

/** "Can start from" (03 §3): the day a recurring job's window opens; null
 *  for one-off jobs. Mirrors private.can_start_from. */
export function canStartFrom(dueOn: string, repeats: RepeatInterval | null): string | null {
  switch (repeats) {
    case "weekly":
      return addDays(dueOn, -1);
    case "monthly":
      return addDays(dueOn, -7);
    case "quarterly":
      return addDays(dueOn, -15);
    case "half_yearly":
      return addMonths(dueOn, -1);
    case "annually":
      return addMonths(dueOn, -2);
    default:
      return null;
  }
}

/** "Can start from" for a list (owner, 09-12-2026): the day, and while the
 *  work is still scheduled, "Open now" or "Opens in 3 days". Null for one-off
 *  work. */
export function startWindow(
  dueOn: string,
  repeats: RepeatInterval | null,
  status: WorkStatus | "scheduled" | "in_progress" | "completed" | "cancelled",
  today: string,
): { from: string; note: string | null; open: boolean } | null {
  const from = canStartFrom(dueOn, repeats);
  if (!from) return null;
  if (status !== "scheduled") return { from, note: null, open: false };
  const days = daysBetween(today, from);
  if (days <= 0) return { from, note: "Open now", open: true };
  return { from, note: days === 1 ? "Opens tomorrow" : `Opens in ${days} days`, open: false };
}

/** ISO date ± whole months, clamped to the month's last day (as Postgres). */
function addMonths(iso: string, months: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return `${ny}-${String(nm).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
}

/** "Due today", "Due in 3 days", "Overdue by 2 days", for open jobs. */
export function dueText(dueOn: string, status: WorkStatus, today: string): string {
  if (!isOpen(status)) return "";
  const days = daysBetween(today, dueOn);
  if (days === 0) return "Due today";
  if (days === 1) return "Due tomorrow";
  if (days > 1) return `Due in ${days} days`;
  return `Overdue by ${-days} ${days === -1 ? "day" : "days"}`;
}

export type PartUsed = { name: string; qty: number };

/** "R32 gas × 1; Capacitor × 2" lines from the form → a clean list. */
export function parseParts(lines: string): PartUsed[] | { error: string } {
  const out: PartUsed[] = [];
  for (const raw of lines.split(/\n|;/)) {
    const line = raw.trim();
    if (!line) continue;
    const m = /^(.*?)(?:\s*[×x*]\s*(\d+))?$/i.exec(line);
    const name = (m?.[1] ?? line).trim();
    const qty = m?.[2] ? Number(m[2]) : 1;
    if (!name) continue;
    if (name.length > 120) return { error: "Keep each part's name under 120 characters." };
    if (qty < 1 || qty > 10000) return { error: `Check the quantity for “${name}”.` };
    out.push({ name, qty });
  }
  if (out.length > 50) return { error: "List up to 50 parts." };
  return out;
}

export function partsText(parts: unknown): string {
  if (!Array.isArray(parts)) return "";
  return parts
    .filter((p): p is PartUsed => typeof p === "object" && p !== null && typeof (p as PartUsed).name === "string")
    .map((p) => (p.qty && p.qty !== 1 ? `${p.name} × ${p.qty}` : p.name))
    .join("; ");
}
