import { canStartFrom } from "@/lib/work-orders";
import { daysBetween } from "@/lib/dates";
import { INSPECTION_STATUS_LABEL, RESULT_LABEL } from "@/lib/inspections";
import type { TableDefaults } from "@/lib/table-params";
import type { InspectionRow } from "./data";

// The inspections list: views, search and sort. Shared by the server page
// and the table.

export const INSPECTIONS_TABLE: TableDefaults = {
  sortable: ["code", "title", "where", "assignee", "due", "start", "status"],
  sort: "due",
  dir: "asc",
};

export type InspectionView = "open" | "overdue" | "unassigned" | "completed" | "failed" | "cancelled" | "all";
export const INSPECTION_VIEWS: InspectionView[] = ["open", "overdue", "unassigned", "completed", "failed", "cancelled", "all"];
export const INSPECTION_VIEW_LABEL: Record<InspectionView, string> = {
  open: "Open",
  overdue: "Overdue",
  unassigned: "No inspector",
  completed: "Completed",
  failed: "Failed",
  cancelled: "Cancelled",
  all: "All",
};

const isOpenStatus = (i: InspectionRow) => i.status === "scheduled" || i.status === "in_progress";

/** Inspections: due date past and not completed (03 §4). */
export const isOverdueInspection = (i: InspectionRow, today: string) => isOpenStatus(i) && daysBetween(today, i.dueOn) < 0;

export function parseInspectionView(query: Record<string, string | string[] | undefined>): InspectionView {
  const v = query.view;
  return typeof v === "string" && (INSPECTION_VIEWS as string[]).includes(v) ? (v as InspectionView) : "open";
}

export function inInspectionView(i: InspectionRow, view: InspectionView, today: string): boolean {
  switch (view) {
    case "open":
      return isOpenStatus(i);
    case "overdue":
      return isOverdueInspection(i, today);
    case "unassigned":
      return isOpenStatus(i) && !i.assignedTo;
    case "completed":
      return i.status === "completed";
    case "failed":
      return i.result === "fail";
    case "cancelled":
      return i.status === "cancelled";
    default:
      return true;
  }
}

export function inspectionViewCounts(rows: readonly InspectionRow[], today: string): Record<InspectionView, number> {
  const out = { open: 0, overdue: 0, unassigned: 0, completed: 0, failed: 0, cancelled: 0, all: rows.length };
  for (const i of rows) for (const v of ["open", "overdue", "unassigned", "completed", "failed", "cancelled"] as const) if (inInspectionView(i, v, today)) out[v] += 1;
  return out;
}

const STATUS_ORDER = { in_progress: 0, scheduled: 1, completed: 2, cancelled: 3 } as const;

export function inspectionSearchText(i: InspectionRow): string {
  return [
    i.code,
    i.title,
    i.templateTitle ?? "",
    i.assetCode ?? "",
    i.assetName ?? "",
    i.place,
    i.assigneeName ?? "",
    INSPECTION_STATUS_LABEL[i.status],
    i.result ? RESULT_LABEL[i.result] : "",
  ].join(" ");
}

export function inspectionSortValue(i: InspectionRow, column: string): string | number | null {
  switch (column) {
    case "code":
      return i.code;
    case "title":
      return i.title;
    case "where":
      return i.assetName ?? i.place;
    case "assignee":
      return i.assigneeName;
    case "due":
      return i.dueOn;
    case "start":
      return canStartFrom(i.dueOn, i.repeats);
    case "status":
      return STATUS_ORDER[i.status];
    default:
      return null;
  }
}
