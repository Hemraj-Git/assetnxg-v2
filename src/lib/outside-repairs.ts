import { daysBetween } from "@/lib/dates";
import type { Database } from "@/lib/supabase/database.types";

// Outside repairs (02 "Outside repairs"; 03 §6). The database numbers them
// (OSR-YYYY-####), takes the asset from the job, refuses a job's completion
// while anything is still out, and tells Admins when something is sent and
// once when it is overdue. These helpers explain it on screen.

export type RepairScope = Database["public"]["Enums"]["repair_scope"];
export type RepairSentBy = Database["public"]["Enums"]["repair_sent_by"];
export type RepairStatus = Database["public"]["Enums"]["repair_status"];
export type RepairOutcome = Database["public"]["Enums"]["repair_outcome"];

export const SCOPE_LABEL: Record<RepairScope, string> = { component: "A part of it", complete_asset: "The whole asset" };
export const SENT_BY_LABEL: Record<RepairSentBy, string> = { technician: "Our technician took it", vendor: "Vendor collected it" };
export const OUTCOME_LABEL: Record<RepairOutcome, string> = {
  repaired: "Repaired",
  replaced: "Replaced by vendor",
  not_repairable: "Not repairable",
};

/** What the register shows: Out, Overdue (expected date passed) or Back. */
export type RepairState = "out" | "overdue" | "returned";
export const REPAIR_STATE_LABEL: Record<RepairState, string> = { out: "Out", overdue: "Overdue", returned: "Back" };

export function repairState(r: { status: RepairStatus; expectedBackOn: string }, today: string): RepairState {
  if (r.status === "returned") return "returned";
  return daysBetween(today, r.expectedBackOn) < 0 ? "overdue" : "out";
}

/** "Back in 3 days", "Due back today", "4 days late", or for a returned
 *  one how long it was away. */
export function repairTimeText(
  r: { status: RepairStatus; sentOn: string; expectedBackOn: string; returnedOn: string | null },
  today: string,
): string {
  if (r.status === "returned" && r.returnedOn) {
    const away = daysBetween(r.sentOn, r.returnedOn);
    return away === 0 ? "Back the same day" : `Away ${away} ${away === 1 ? "day" : "days"}`;
  }
  const left = daysBetween(today, r.expectedBackOn);
  if (left === 0) return "Due back today";
  if (left > 0) return `Back in ${left} ${left === 1 ? "day" : "days"}`;
  return `${-left} ${left === -1 ? "day" : "days"} late`;
}

/** The part's name, or the asset for a whole-asset repair. */
export function repairWhat(r: { scope: RepairScope; componentName: string | null; assetName: string | null }): string {
  if (r.scope === "component" && r.componentName) return r.componentName;
  return r.assetName ?? "The asset";
}

/** Only open maintenance jobs send things out (housekeeping never). */
export function canSendFromJob(job: { kind: string; status: string }): boolean {
  return job.kind !== "housekeeping" && (job.status === "scheduled" || job.status === "in_progress");
}
