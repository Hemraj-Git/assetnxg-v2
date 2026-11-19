import { addDays, daysBetween, todayIso } from "@/lib/dates";
import type { AssetStatus } from "@/lib/assets";

// Dashboard figures (02 "Dashboard"; 05 approved additions: "Needs
// attention", charts with period and campus filters, pass rate, "PM done on
// time"). Pure: the page loads rows (RLS and modules already applied) and
// these turn them into numbers, all in the client's time zone.

export type Period = 30 | 90 | 365;
export const PERIODS: Period[] = [30, 90, 365];
export const PERIOD_LABEL: Record<Period, string> = { 30: "Last 30 days", 90: "Last 90 days", 365: "Last 12 months" };

export function parsePeriod(v: unknown): Period {
  const n = Number(v);
  return (PERIODS as number[]).includes(n) ? (n as Period) : 30;
}

export type JobFact = {
  kind: "preventive" | "corrective" | "housekeeping";
  status: "scheduled" | "in_progress" | "completed" | "cancelled";
  dueOn: string;
  createdAt: string;
  completedAt: string | null;
  assigned: boolean;
};
export type RequestFact = { status: "open" | "in_progress" | "resolved" | "closed"; dueAt: string; hasJob: boolean; createdAt: string };
export type InspectionFact = {
  status: "scheduled" | "in_progress" | "completed" | "cancelled";
  result: "pass" | "fail" | "not_applicable" | null;
  dueOn: string;
  completedAt: string | null;
};
export type RepairFact = { status: "out" | "returned"; expectedBackOn: string };

const openJob = (s: JobFact["status"] | InspectionFact["status"]) => s === "scheduled" || s === "in_progress";
const activeRequest = (s: RequestFact["status"]) => s === "open" || s === "in_progress";

/** The IST calendar date of a timestamp. */
export const dayOf = (ts: string, timeZone: string) => todayIso(timeZone, new Date(ts));

export function headline(
  input: { jobs: JobFact[]; requests: RequestFact[]; inspections: InspectionFact[]; repairs: RepairFact[]; roomsBookedToday: number },
  today: string,
) {
  return {
    openRequests: input.requests.filter((r) => activeRequest(r.status)).length,
    pmDue: input.jobs.filter((j) => j.kind === "preventive" && openJob(j.status) && daysBetween(today, j.dueOn) <= 0).length,
    inspectionsPending: input.inspections.filter((i) => openJob(i.status)).length,
    roomsBookedToday: input.roomsBookedToday,
    outForRepair: input.repairs.filter((r) => r.status === "out").length,
  };
}

export type Attention = { key: string; label: string; count: number; href: string; tone: "danger" | "warning" };

/** What needs someone today; only non-zero items are shown. */
export function needsAttention(
  input: { jobs: JobFact[]; requests: RequestFact[]; inspections: InspectionFact[]; repairs: RepairFact[]; contractsEnding: number },
  today: string,
  now: Date,
): Attention[] {
  const items: Attention[] = [
    {
      key: "sla",
      label: "Requests past their deadline",
      count: input.requests.filter((r) => activeRequest(r.status) && new Date(r.dueAt).getTime() < now.getTime()).length,
      href: "/admin/service-requests?view=overdue",
      tone: "danger",
    },
    {
      key: "overdue-jobs",
      label: "Jobs overdue",
      count: input.jobs.filter((j) => openJob(j.status) && daysBetween(today, j.dueOn) < 0).length,
      href: "/admin/work-orders?view=overdue",
      tone: "danger",
    },
    {
      key: "overdue-inspections",
      label: "Inspections overdue",
      count: input.inspections.filter((i) => openJob(i.status) && daysBetween(today, i.dueOn) < 0).length,
      href: "/admin/inspections?view=overdue",
      tone: "danger",
    },
    {
      key: "unassigned",
      label: "Jobs with no one assigned",
      count: input.jobs.filter((j) => openJob(j.status) && !j.assigned).length,
      href: "/admin/work-orders?view=unassigned",
      tone: "warning",
    },
    {
      key: "repairs",
      label: "Outside repairs overdue",
      count: input.repairs.filter((r) => r.status === "out" && daysBetween(today, r.expectedBackOn) < 0).length,
      href: "/admin/outside-repairs?view=overdue",
      tone: "warning",
    },
    {
      key: "contracts",
      label: "AMCs and warranties ending or ended",
      count: input.contractsEnding,
      href: "/admin/contracts?state=attention",
      tone: "warning",
    },
  ];
  return items.filter((i) => i.count > 0);
}

/** Monday of the week holding an ISO date. */
export function weekStart(iso: string): string {
  const wd = new Date(`${iso}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  return addDays(iso, -((wd + 6) % 7));
}

/** Jobs raised per week (30/90 days) or month (12 months), by kind. */
export function jobsRaised(jobs: JobFact[], period: Period, today: string, timeZone: string) {
  const from = addDays(today, -(period - 1));
  const monthly = period === 365;
  const keyOf = (iso: string) => (monthly ? iso.slice(0, 7) : weekStart(iso));
  const buckets: string[] = [];
  if (monthly) {
    const [y, m] = today.split("-").map(Number);
    for (let i = 11; i >= 0; i--) {
      const d = new Date(Date.UTC(y, m - 1 - i, 1));
      buckets.push(d.toISOString().slice(0, 7));
    }
  } else {
    for (let w = weekStart(from); w <= today; w = addDays(w, 7)) buckets.push(w);
  }
  const rows = new Map(buckets.map((b) => [b, { preventive: 0, corrective: 0, housekeeping: 0 }]));
  for (const j of jobs) {
    const day = dayOf(j.createdAt, timeZone);
    if (day < from || day > today) continue;
    const row = rows.get(keyOf(day));
    if (row) row[j.kind] += 1;
  }
  const label = (b: string) =>
    monthly
      ? new Intl.DateTimeFormat("en-GB", { month: "short", timeZone: "UTC" }).format(new Date(`${b}-01T00:00:00Z`))
      : `${b.slice(8, 10)}-${b.slice(5, 7)}`;
  return buckets.map((b) => ({ period: label(b), ...rows.get(b)! }));
}

/** Inspections completed in the period: passed ÷ completed (03 §8). */
export function passRate(inspections: InspectionFact[], period: Period, today: string, timeZone: string) {
  const from = addDays(today, -(period - 1));
  const done = inspections.filter((i) => i.status === "completed" && i.completedAt && dayOf(i.completedAt, timeZone) >= from);
  return { passed: done.filter((i) => i.result === "pass").length, completed: done.length };
}

/** Preventive jobs completed in the period on or before their due date. */
export function pmOnTime(jobs: JobFact[], period: Period, today: string, timeZone: string) {
  const from = addDays(today, -(period - 1));
  const done = jobs.filter((j) => j.kind === "preventive" && j.status === "completed" && j.completedAt && dayOf(j.completedAt, timeZone) >= from);
  return { onTime: done.filter((j) => dayOf(j.completedAt!, timeZone) <= j.dueOn).length, completed: done.length };
}

export function assetMix(assets: { status: AssetStatus }[]): Record<AssetStatus, number> {
  const out: Record<AssetStatus, number> = { operational: 0, under_maintenance: 0, in_storage: 0, retired: 0 };
  for (const a of assets) out[a.status] += 1;
  return out;
}

/** "75%", or "—" when nothing was completed (never 100% of nothing). */
export const percentText = (part: number, whole: number) => (whole === 0 ? "—" : `${Math.round((part / whole) * 100)}%`);
