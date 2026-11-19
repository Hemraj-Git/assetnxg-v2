import { daysBetween } from "@/lib/dates";
import type { InspectionResult, InspectionStatus } from "@/lib/inspections";
import type { RepeatInterval } from "@/lib/templates";
import { canStartFrom } from "@/lib/work-orders";

// The Inspections tab (v1 fieldInspections): the list, when one may be
// started, and what stops a submit. Pure; "today" is the client's (IST) date.

export type FieldInspection = { status: InspectionStatus; result: InspectionResult | null; dueOn: string; completedAt: string | null; repeats: RepeatInterval | null };
export type InspectionFilter = "todo" | "passed" | "defects";

const open = (i: Pick<FieldInspection, "status">) => i.status === "scheduled" || i.status === "in_progress";

export function inspectionCounts(list: readonly FieldInspection[], today: string) {
  const live = list.filter(open);
  return {
    todo: live.length,
    overdue: live.filter((i) => daysBetween(today, i.dueOn) < 0).length,
    passed: list.filter((i) => i.status === "completed" && i.result === "pass").length,
    defects: list.filter((i) => i.status === "completed" && i.result === "fail").length,
  };
}

/** To do: soonest due first. Done: most recent first. */
export function inspectionsFor<T extends FieldInspection>(list: readonly T[], filter: InspectionFilter): T[] {
  if (filter === "todo") return list.filter(open).sort((a, b) => a.dueOn.localeCompare(b.dueOn));
  const result = filter === "passed" ? "pass" : "fail";
  return list
    .filter((i) => i.status === "completed" && i.result === result)
    .sort((a, b) => (b.completedAt ?? b.dueOn).localeCompare(a.completedAt ?? a.dueOn));
}

/** Before its "Can start from" date an inspection is locked: when it opens. */
export function inspectionLock(i: Pick<FieldInspection, "status" | "dueOn" | "repeats">, today: string): string | null {
  if (!open(i)) return null;
  const opens = canStartFrom(i.dueOn, i.repeats);
  return opens && daysBetween(today, opens) > 0 ? opens : null;
}

export type Checkpoint = { key: string; text: string; mandatory: boolean; photoRequired: boolean; instructions: string | null };
export type CheckpointAnswer = { value?: "pass" | "fail" | "na"; remarks?: string };

/** What stops a submit, in screen order (v1; the database checks the same):
 *  a photo at the start and one at the end, every required checkpoint
 *  answered, "What is wrong" on a Fail, a photo where a checkpoint asks. */
export function inspectionProblems(d: {
  items: Checkpoint[];
  answers: Record<string, CheckpointAnswer>;
  photos: Record<string, boolean>;
  startPhoto: boolean;
  endPhoto: boolean;
  uploading: number;
  failed: number;
}): { field: string; message: string }[] {
  const out: { field: string; message: string }[] = [];
  if (d.uploading > 0) out.push({ field: "photos", message: "Wait for the photos to finish uploading." });
  if (d.failed > 0) out.push({ field: "photos", message: "A photo didn't upload. Retry it or take it again." });
  if (!d.startPhoto) out.push({ field: "start", message: "Take the photo at the asset before starting." });
  for (const item of d.items) {
    const a = d.answers[item.key] ?? {};
    if (item.mandatory && !a.value) out.push({ field: item.key, message: "Choose PASS, FAIL or N/A." });
    else if (a.value === "fail" && !a.remarks?.trim()) out.push({ field: item.key, message: "Say what is wrong." });
    if (item.photoRequired && a.value && a.value !== "na" && !d.photos[item.key]) out.push({ field: item.key, message: "Take the photo for this checkpoint." });
  }
  if (!d.endPhoto) out.push({ field: "end", message: "Take the photo at the end of the inspection." });
  return out;
}
