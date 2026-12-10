import { canStartFrom } from "@/lib/work-orders";
import { PRIORITY_LABEL } from "@/lib/categories";
import type { TableDefaults } from "@/lib/table-params";
import { WORK_KIND_LABEL, WORK_STATUS_LABEL, displayCode, isOpen, isOverdue } from "@/lib/work-orders";
import type { WorkOrderRow } from "./data";

// The work orders list: views, search and sort. Shared by the server page
// and the table.

export const WORK_ORDERS_TABLE: TableDefaults = {
  sortable: ["code", "title", "where", "assignee", "due", "start", "priority", "status"],
  sort: "due",
  dir: "asc",
};

export type WorkView = "open" | "overdue" | "unassigned" | "completed" | "cancelled" | "all";
export const WORK_VIEWS: WorkView[] = ["open", "overdue", "unassigned", "completed", "cancelled", "all"];
export const WORK_VIEW_LABEL: Record<WorkView, string> = {
  open: "Open",
  overdue: "Overdue",
  unassigned: "Pending assignment",
  completed: "Completed",
  cancelled: "Cancelled",
  all: "All",
};

export type WorkFilters = { view: WorkView; assignee: string | null };

export function parseWorkFilters(query: Record<string, string | string[] | undefined>, people: Set<string>): WorkFilters {
  const v = query.view;
  const a = query.assignee;
  return {
    view: typeof v === "string" && (WORK_VIEWS as string[]).includes(v) ? (v as WorkView) : "open",
    assignee: typeof a === "string" && (a === "none" || people.has(a)) ? a : null,
  };
}

export function inView(w: WorkOrderRow, view: WorkView, today: string): boolean {
  switch (view) {
    case "open":
      return isOpen(w.status);
    case "overdue":
      return isOverdue(w.dueOn, w.status, today);
    case "unassigned":
      return isOpen(w.status) && !w.assignedTo;
    case "completed":
      return w.status === "completed";
    case "cancelled":
      return w.status === "cancelled";
    default:
      return true;
  }
}

export function applyWorkFilters(rows: readonly WorkOrderRow[], f: WorkFilters, today: string): WorkOrderRow[] {
  return rows.filter(
    (w) =>
      inView(w, f.view, today) &&
      (!f.assignee || (f.assignee === "none" ? !w.assignedTo : w.assignedTo === f.assignee)),
  );
}

export function viewCounts(rows: readonly WorkOrderRow[], today: string): Record<WorkView, number> {
  const out = { open: 0, overdue: 0, unassigned: 0, completed: 0, cancelled: 0, all: rows.length };
  for (const w of rows) {
    for (const v of ["open", "overdue", "unassigned", "completed", "cancelled"] as const) if (inView(w, v, today)) out[v] += 1;
  }
  return out;
}

const PRIORITY_ORDER = { critical: 0, high: 1, medium: 2, low: 3 } as const;
const STATUS_ORDER = { in_progress: 0, scheduled: 1, completed: 2, cancelled: 3 } as const;

export function workSearchText(w: WorkOrderRow): string {
  return [
    displayCode(w.code),
    w.title,
    WORK_KIND_LABEL[w.kind],
    w.assetCode ?? "",
    w.assetName ?? "",
    w.place,
    w.assigneeName ?? "",
    PRIORITY_LABEL[w.priority],
    WORK_STATUS_LABEL[w.status],
  ].join(" ");
}

export function workSortValue(w: WorkOrderRow, column: string): string | number | null {
  switch (column) {
    case "code":
      return w.code;
    case "title":
      return w.title;
    case "where":
      return w.assetName ?? w.place;
    case "assignee":
      return w.assigneeName;
    case "due":
      return w.dueOn;
    case "start":
      return canStartFrom(w.dueOn, w.repeats);
    case "priority":
      return PRIORITY_ORDER[w.priority];
    case "status":
      return STATUS_ORDER[w.status];
    default:
      return null;
  }
}
