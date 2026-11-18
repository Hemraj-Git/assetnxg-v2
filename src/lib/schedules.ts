import { addDays, daysBetween } from "@/lib/dates";
import type { RepeatInterval } from "@/lib/templates";

// PM schedules (03 §2). The database checks the first date (today to 2
// years ahead), never runs a checklist twice on one asset, and makes each
// next job from the day the last was done.

const MONTHS: Record<RepeatInterval, number> = { weekly: 0, monthly: 1, quarterly: 3, half_yearly: 6, annually: 12 };

/** ISO date + one interval (weekly = 7 days; months clamp to month end). */
export function addInterval(iso: string, repeats: RepeatInterval): string {
  if (repeats === "weekly") return addDays(iso, 7);
  const [y, m, d] = iso.split("-").map(Number);
  const total = y * 12 + (m - 1) + MONTHS[repeats];
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return `${ny}-${String(nm).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
}

/** The last day a first job may be due: 2 years from today. */
export function latestFirstDue(today: string): string {
  const [y, m, d] = today.split("-").map(Number);
  const last = new Date(Date.UTC(y + 2, m, 0)).getUTCDate();
  return `${y + 2}-${String(m).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
}

/** The first job's suggested date (03 §2, firstSchedule.ts): an asset last
 *  serviced (legacy) is next due one interval after that; otherwise on its
 *  installation date if still ahead; never before today. */
export function suggestFirstDue(
  asset: { installationDate: string | null; lastServicedOn: string | null },
  repeats: RepeatInterval,
  today: string,
): string {
  const base = asset.lastServicedOn ? addInterval(asset.lastServicedOn, repeats) : asset.installationDate;
  if (!base || daysBetween(today, base) < 0) return today;
  const latest = latestFirstDue(today);
  return daysBetween(base, latest) < 0 ? latest : base;
}

/** "Can be from today to DD-MM-YYYY" check for a typed date. */
export function firstDueProblem(iso: string, today: string): string | null {
  if (daysBetween(today, iso) < 0) return "The first job can't be due before today.";
  if (daysBetween(iso, latestFirstDue(today)) < 0) return "The first job must be due within 2 years.";
  return null;
}
