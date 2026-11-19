import { daysBetween, formatDate } from "@/lib/dates";
import type { RepeatInterval } from "@/lib/templates";
import { canStartFrom, type WorkKind, type WorkStatus } from "@/lib/work-orders";

// Jobs in the field app (v1 fieldTasks): how a job's date reads, which jobs a
// filter shows and in what order, when a preventive job may be started, and
// what still stops a save. Pure; "today" is the client's (IST) date.

export type FieldJob = {
  kind: WorkKind;
  status: WorkStatus;
  dueOn: string;
  priority: "critical" | "high" | "medium" | "low";
  completedAt: string | null;
  repeats: RepeatInterval | null;
};

const open = (s: WorkStatus) => s === "scheduled" || s === "in_progress";

/** "Breakdown" is what the field calls a corrective job. */
export const JOB_KIND: Record<WorkKind, "Preventive" | "Breakdown" | "Cleaning"> = {
  preventive: "Preventive",
  corrective: "Breakdown",
  housekeeping: "Cleaning",
};

/** "Due today", "Due tomorrow", "Due DD-MM-YYYY", or once late
 *  "Overdue by 2 days · was due DD-MM-YYYY"; finished jobs say so. */
export function jobDateText(j: Pick<FieldJob, "status" | "dueOn"> & { completedOn?: string | null }, today: string): { text: string; overdue: boolean } {
  if (j.status === "completed") return { text: j.completedOn ? `Completed ${formatDate(j.completedOn)}` : "Completed", overdue: false };
  if (j.status === "cancelled") return { text: "Cancelled", overdue: false };
  const days = daysBetween(today, j.dueOn);
  if (days === 0) return { text: "Due today", overdue: false };
  if (days === 1) return { text: "Due tomorrow", overdue: false };
  if (days > 1) return { text: `Due ${formatDate(j.dueOn)}`, overdue: false };
  return { text: `Overdue by ${-days} ${days === -1 ? "day" : "days"} · was due ${formatDate(j.dueOn)}`, overdue: true };
}

/** A preventive job before its "Can start from" date is locked: when it opens. */
export function preventiveLock(j: Pick<FieldJob, "kind" | "status" | "dueOn" | "repeats">, today: string): string | null {
  if (j.kind !== "preventive" || !open(j.status)) return null;
  const opens = canStartFrom(j.dueOn, j.repeats);
  return opens && daysBetween(today, opens) > 0 ? opens : null;
}

export type TaskFilter = "all" | "preventive" | "corrective" | "completed";

export function taskCounts(list: readonly Pick<FieldJob, "kind" | "status">[]) {
  const live = list.filter((j) => open(j.status));
  return {
    open: live.length,
    preventive: live.filter((j) => j.kind === "preventive").length,
    corrective: live.filter((j) => j.kind === "corrective").length,
    completed: list.filter((j) => j.status === "completed").length,
  };
}

const RANK = { critical: 0, high: 1, medium: 2, low: 3 } as const;

/** Open work: earliest due first (overdue on top), then the more urgent.
 *  Finished work: most recently completed first. */
export function tasksFor<T extends FieldJob>(list: readonly T[], filter: TaskFilter): T[] {
  if (filter === "completed") {
    return list.filter((j) => j.status === "completed").sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? ""));
  }
  return list
    .filter((j) => open(j.status) && (filter === "all" || j.kind === filter))
    .sort((a, b) => a.dueOn.localeCompare(b.dueOn) || RANK[a.priority] - RANK[b.priority]);
}

export type CleaningFilter = "open" | "scheduled" | "in_progress" | "completed";

export function cleaningCounts(list: readonly Pick<FieldJob, "status">[]) {
  return {
    open: list.filter((j) => open(j.status)).length,
    scheduled: list.filter((j) => j.status === "scheduled").length,
    in_progress: list.filter((j) => j.status === "in_progress").length,
    completed: list.filter((j) => j.status === "completed").length,
  };
}

export function cleaningFor<T extends FieldJob>(list: readonly T[], filter: CleaningFilter): T[] {
  if (filter === "completed") return tasksFor(list, "completed");
  const live = tasksFor(list, "all");
  return filter === "open" ? live : live.filter((j) => j.status === filter);
}

export type SaveIntent = "progress" | "complete";
export type DraftField = "startPhoto" | "completionPhoto" | "solution" | "vendorId" | "vendorTicketNo" | "photos" | "outsideRepair";
export type DraftProblem = { field: DraftField; message: string };

/** What stops this save, in screen order (v1 draftProblems; the database
 *  checks the same in field_save_job). */
export function draftProblems(
  d: {
    kind: WorkKind;
    doneBy: "in_house" | "vendor";
    startPhoto: string;
    completionPhoto: string;
    vendorId: string;
    vendorTicketNo: string;
    solution: string;
    uploading: number;
    failed: number;
    stillOut: string | null;
  },
  intent: SaveIntent,
): DraftProblem[] {
  const problems: DraftProblem[] = [];
  if (d.uploading > 0) problems.push({ field: "photos", message: "Wait for the photos to finish uploading." });
  if (d.failed > 0) problems.push({ field: "photos", message: "A photo didn't upload. Retry it or take it again." });
  const vendorJob = d.kind === "corrective" && d.doneBy === "vendor";
  if (vendorJob && !d.vendorId) problems.push({ field: "vendorId", message: "Choose the vendor." });
  if (intent === "complete") {
    if (d.kind === "housekeeping") {
      if (!d.completionPhoto) problems.push({ field: "completionPhoto", message: "Take the after-cleaning photo." });
    } else {
      if (vendorJob && d.vendorId && !d.vendorTicketNo.trim()) problems.push({ field: "vendorTicketNo", message: "Enter the vendor's ticket or job number." });
      if (!vendorJob && !d.startPhoto) problems.push({ field: "startPhoto", message: "Take the photo with the asset on site." });
      if (d.kind === "corrective" && !d.solution.trim()) problems.push({ field: "solution", message: "Say what was done to fix it." });
      if (d.kind === "corrective" && !vendorJob && !d.completionPhoto) problems.push({ field: "completionPhoto", message: "Take the after-repair photo." });
      if (d.kind === "preventive" && !d.completionPhoto) problems.push({ field: "completionPhoto", message: "Take the completion proof photo." });
    }
    if (d.stillOut) problems.push({ field: "outsideRepair", message: d.stillOut });
  }
  return problems;
}

/** "Expected back DD-MM-YYYY (in 7 days)" / "(today)" / "(2 days late)". */
export function expectedBackText(expected: string, today: string): { text: string; late: boolean } {
  const days = daysBetween(today, expected);
  const when = days === 0 ? "today" : days > 0 ? `in ${days} ${days === 1 ? "day" : "days"}` : `${-days} ${days === -1 ? "day" : "days"} late`;
  return { text: `Expected back ${formatDate(expected)} (${when})`, late: days < 0 };
}

/** A room's floor as people say it: "2" → "Floor 2", "Ground" → "Ground floor". */
export function floorText(floor: string | null | undefined): string {
  const f = (floor ?? "").trim();
  if (!f) return "";
  if (/^\d+$/.test(f)) return `Floor ${f}`;
  return /\bfloor\b/i.test(f) ? f : `${f} floor`;
}
