import { daysBetween } from "@/lib/dates";
import type { ItemType } from "@/lib/procurement";

// Procurement by department (owner, 28-11-2026): every request belongs to the
// requester's department, so requests and spend can be counted per
// department and by what was bought (asset, consumable, service). Pure, so
// the reports and the dashboard panel add up the same way, unit-tested.

export type AnalyticsRequisition = {
  id: string;
  department: string;
  status: string;
  urgent: boolean;
  /** ISO dates (in the client's time zone). */
  createdOn: string;
  closedOn: string | null;
};

/** One PO line sent to a vendor (not cancelled), with GST. */
export type AnalyticsPoLine = { department: string; itemType: ItemType; value: number; /** ISO date it went to the vendor. */ sentOn: string };

export type DepartmentRow = {
  department: string;
  raised: number;
  completed: number;
  rejected: number;
  open: number;
  urgent: number;
  asset: number;
  consumable: number;
  service: number;
  total: number;
  /** Average days from raised to completed, or null. */
  avgDays: number | null;
};

const OPEN = new Set(["submitted", "returned", "need_approved", "selection_pending", "spend_pending", "approved", "ordered"]);
const round2 = (n: number) => Math.round(n * 100) / 100;

/** Requests raised in the period and spend sent in the period, per
 *  department; departments with nothing are left out. Sorted by spend. */
export function byDepartment(reqs: readonly AnalyticsRequisition[], lines: readonly AnalyticsPoLine[]): DepartmentRow[] {
  const rows = new Map<string, DepartmentRow & { days: number[] }>();
  const row = (d: string) => {
    let r = rows.get(d);
    if (!r) {
      r = { department: d, raised: 0, completed: 0, rejected: 0, open: 0, urgent: 0, asset: 0, consumable: 0, service: 0, total: 0, avgDays: null, days: [] };
      rows.set(d, r);
    }
    return r;
  };
  for (const q of reqs) {
    if (q.status === "draft") continue;
    const r = row(q.department);
    r.raised += 1;
    if (q.urgent) r.urgent += 1;
    if (q.status === "completed") {
      r.completed += 1;
      if (q.closedOn) r.days.push(daysBetween(q.createdOn, q.closedOn));
    } else if (q.status === "rejected") r.rejected += 1;
    else if (OPEN.has(q.status)) r.open += 1;
  }
  for (const l of lines) {
    const r = row(l.department);
    r[l.itemType] = round2(r[l.itemType] + l.value);
    r.total = round2(r.total + l.value);
  }
  return [...rows.values()]
    .map(({ days, ...r }) => ({ ...r, avgDays: days.length ? Math.round((days.reduce((a, b) => a + b, 0) / days.length) * 10) / 10 : null }))
    .sort((a, b) => b.total - a.total || b.raised - a.raised || a.department.localeCompare(b.department));
}

/** Spend per department per month ("YYYY-MM"), months in order. */
export function spendByMonth(lines: readonly AnalyticsPoLine[]): { department: string; month: string; asset: number; consumable: number; service: number; total: number }[] {
  const out = new Map<string, { department: string; month: string; asset: number; consumable: number; service: number; total: number }>();
  for (const l of lines) {
    const month = l.sentOn.slice(0, 7);
    const k = `${l.department}|${month}`;
    const r = out.get(k) ?? { department: l.department, month, asset: 0, consumable: 0, service: 0, total: 0 };
    r[l.itemType] = round2(r[l.itemType] + l.value);
    r.total = round2(r.total + l.value);
    out.set(k, r);
  }
  return [...out.values()].sort((a, b) => a.month.localeCompare(b.month) || b.total - a.total || a.department.localeCompare(b.department));
}

/** A PO line's value with GST. */
export const lineValue = (lineTotal: number, taxPercent: number) => round2(lineTotal * (1 + taxPercent / 100));
