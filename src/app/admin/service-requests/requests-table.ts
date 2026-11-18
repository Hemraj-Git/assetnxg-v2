import { PRIORITY_LABEL } from "@/lib/categories";
import { REQUEST_KIND_LABEL, REQUEST_STATUS_LABEL, isActive, slaBreached } from "@/lib/service-requests";
import type { TableDefaults } from "@/lib/table-params";
import type { RequestRow } from "./data";

// The service requests list: views, search and sort. Shared by the server
// page and the table.

export const REQUESTS_TABLE: TableDefaults = {
  sortable: ["code", "title", "where", "priority", "raised", "due", "status"],
  sort: "raised",
  dir: "desc",
};

export type RequestView = "active" | "no_job" | "overdue" | "resolved" | "closed" | "all";
export const REQUEST_VIEWS: RequestView[] = ["active", "no_job", "overdue", "resolved", "closed", "all"];
export const REQUEST_VIEW_LABEL: Record<RequestView, string> = {
  active: "Open",
  no_job: "Waiting for a job",
  overdue: "Past SLA",
  resolved: "Resolved",
  closed: "Closed",
  all: "All",
};

export function parseRequestView(query: Record<string, string | string[] | undefined>): RequestView {
  const v = query.view;
  return typeof v === "string" && (REQUEST_VIEWS as string[]).includes(v) ? (v as RequestView) : "active";
}

export function inRequestView(r: RequestRow, view: RequestView, now: Date): boolean {
  switch (view) {
    case "active":
      return isActive(r.status);
    case "no_job":
      return r.status === "open" && !r.job;
    case "overdue":
      return slaBreached(r.dueAt, r.status, now);
    case "resolved":
      return r.status === "resolved";
    case "closed":
      return r.status === "closed";
    default:
      return true;
  }
}

export function requestViewCounts(rows: readonly RequestRow[], now: Date): Record<RequestView, number> {
  const out: Record<RequestView, number> = { active: 0, no_job: 0, overdue: 0, resolved: 0, closed: 0, all: rows.length };
  for (const r of rows) for (const v of ["active", "no_job", "overdue", "resolved", "closed"] as const) if (inRequestView(r, v, now)) out[v] += 1;
  return out;
}

const PRIORITY_ORDER = { critical: 0, high: 1, medium: 2, low: 3 } as const;
const STATUS_ORDER = { open: 0, in_progress: 1, resolved: 2, closed: 3 } as const;

export function requestSearchText(r: RequestRow): string {
  return [
    r.code,
    r.title,
    r.description,
    REQUEST_KIND_LABEL[r.kind],
    r.place,
    r.assetCode ?? "",
    r.assetName ?? "",
    r.requesterName,
    r.requesterEmail ?? "",
    PRIORITY_LABEL[r.priority],
    REQUEST_STATUS_LABEL[r.status],
    r.job?.code ?? "",
  ].join(" ");
}

export function requestSortValue(r: RequestRow, column: string): string | number | null {
  switch (column) {
    case "code":
      return r.code;
    case "title":
      return r.title;
    case "where":
      return r.place;
    case "priority":
      return PRIORITY_ORDER[r.priority];
    case "raised":
      return r.createdAt;
    case "due":
      return isActive(r.status) ? r.dueAt : null;
    case "status":
      return STATUS_ORDER[r.status];
    default:
      return null;
  }
}
