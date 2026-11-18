import type { Database } from "@/lib/supabase/database.types";

// Inspections (02 "Inspections"; 03 §8). The database numbers them, checks
// the closing rules, works out the result, makes the corrective job when
// one fails and the next one when scheduled; these helpers explain it.

export type InspectionStatus = Database["public"]["Enums"]["inspection_status"];
export type InspectionResult = Database["public"]["Enums"]["inspection_result"];

export const INSPECTION_STATUS_LABEL: Record<InspectionStatus, string> = {
  scheduled: "Scheduled",
  in_progress: "In progress",
  completed: "Completed",
  cancelled: "Cancelled",
};

export const RESULT_LABEL: Record<InspectionResult, string> = { pass: "Pass", fail: "Fail", not_applicable: "Not applicable" };

export type Checkpoint = { key: string; text: string; mandatory: boolean; photoRequired: boolean; instructions: string | null };
export type Answer = { value?: string; remarks?: string; photo?: string };
export type Answers = Record<string, Answer>;
export type CheckpointValue = "pass" | "fail" | "na";

export const CHECKPOINT_LABEL: Record<CheckpointValue, string> = { pass: "Pass", fail: "Fail", na: "N/A" };

export function readCheckpoints(raw: unknown): Checkpoint[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((e): e is Record<string, unknown> => typeof e === "object" && e !== null)
    .map((e) => ({
      key: String(e.key ?? ""),
      text: String(e.text ?? ""),
      mandatory: e.mandatory === true,
      photoRequired: e.photo_required === true,
      instructions: typeof e.instructions === "string" && e.instructions ? e.instructions : null,
    }));
}

export function readAnswers(raw: unknown): Answers {
  return raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Answers) : {};
}

/** As the database decides it on completion (private.inspection_outcome). */
export function inspectionOutcome(items: readonly Checkpoint[], answers: Answers): InspectionResult {
  const values = items.map((i) => answers[i.key]?.value ?? "");
  if (values.includes("fail")) return "fail";
  if (values.some((v) => v !== "") && values.every((v) => v === "" || v === "na")) return "not_applicable";
  return "pass";
}

/** What still stops it being completed (private.inspection_gap), or null. */
export function inspectionGap(items: readonly Checkpoint[], answers: Answers): string | null {
  for (const i of items) {
    const a = answers[i.key] ?? {};
    const value = (a.value ?? "").trim();
    if (i.mandatory && !value) return `Answer “${i.text}” first.`;
    if (value === "fail" && !(a.remarks ?? "").trim()) return `Say what is wrong for “${i.text}”.`;
    if (i.photoRequired && value && value !== "na" && !a.photo) return `Add the photo for “${i.text}” first.`;
  }
  return null;
}

/** Compliance = passed ÷ completed; none completed → "—", never 100% (03 §8). */
export function complianceText(results: readonly (InspectionResult | null)[]): string {
  const done = results.filter((r): r is InspectionResult => r !== null);
  if (done.length === 0) return "—";
  return `${Math.round((done.filter((r) => r === "pass").length / done.length) * 100)}%`;
}
