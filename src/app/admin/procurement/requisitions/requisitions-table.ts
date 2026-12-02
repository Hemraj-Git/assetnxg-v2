import { REQUEST_KIND_LABEL, REQUISITION_STATUS_LABEL, type RequestKind, type RequisitionStatus } from "@/lib/procurement";
import type { NextStep } from "@/lib/next-step";
import type { TableDefaults } from "@/lib/table-params";

// Desk list of requisitions: the views, search and sort. Shared by the
// server page and the table. Rows are RequisitionRow (lib/requisitions-server).

type Row = {
  code: string;
  title: string;
  departmentId: string;
  departmentName: string;
  requesterName: string;
  requesterId: string | null;
  status: RequisitionStatus;
  estimatedTotal: number;
  createdAt: string;
  currentStep: string | null;
  kind: RequestKind;
  urgent: boolean;
  /** What I do next, if anything. */
  next: NextStep | null;
  waitingSince: string;
};

export type RequisitionView = "waiting" | "open" | "mine" | "sent_back" | "all";

export const REQUISITION_VIEWS: readonly { key: RequisitionView; label: string }[] = [
  { key: "waiting", label: "Waiting for me" },
  { key: "open", label: "In progress" },
  { key: "mine", label: "Raised by me" },
  { key: "sent_back", label: "Sent back" },
  { key: "all", label: "All" },
];

// Done with: everything issued, rejected or withdrawn.
const CLOSED: readonly RequisitionStatus[] = ["completed", "rejected", "cancelled"];

export function parseRequisitionView(value: unknown, fallback: RequisitionView = "waiting"): RequisitionView {
  return REQUISITION_VIEWS.some((v) => v.key === value) ? (value as RequisitionView) : fallback;
}

/** The departments a person heads, and everything under them. */
export function departmentsUnder(all: readonly { id: string; parent_id: string | null; head_user_id: string | null }[], me: string): Set<string> {
  const out = new Set(all.filter((d) => d.head_user_id === me).map((d) => d.id));
  for (let grew = true; grew; ) {
    grew = false;
    for (const d of all) {
      if (d.parent_id && out.has(d.parent_id) && !out.has(d.id)) {
        out.add(d.id);
        grew = true;
      }
    }
  }
  return out;
}

export function inRequisitionView(r: Row, view: RequisitionView, me: string): boolean {
  if (view === "waiting") return r.next !== null;
  if (view === "mine") return r.requesterId === me;
  if (view === "sent_back") return r.status === "returned";
  if (view === "open") return r.status !== "draft" && !CLOSED.includes(r.status);
  return true;
}

export function requisitionViewCounts(rows: readonly Row[], me: string): Record<RequisitionView, number> {
  return {
    waiting: rows.filter((r) => inRequisitionView(r, "waiting", me)).length,
    open: rows.filter((r) => inRequisitionView(r, "open", me)).length,
    mine: rows.filter((r) => inRequisitionView(r, "mine", me)).length,
    sent_back: rows.filter((r) => inRequisitionView(r, "sent_back", me)).length,
    all: rows.length,
  };
}

export const REQUISITIONS_TABLE: TableDefaults = {
  sortable: ["code", "title", "total", "status", "raised"],
  sort: "raised",
  dir: "desc",
};

/** What waits for me: urgent first, then the longest waiting. */
export const WAITING_TABLE: TableDefaults = { sortable: ["code", "title", "total", "status", "next"], sort: "next", dir: "asc" };

export function requisitionSearchText(r: Row): string {
  return [r.code, r.title, r.departmentName, r.requesterName, REQUISITION_STATUS_LABEL[r.status], r.currentStep ?? "", r.next?.label ?? "", REQUEST_KIND_LABEL[r.kind], r.urgent ? "Urgent" : ""].join(" ");
}

export function requisitionSortValue(r: Row, column: string): string | number | null {
  switch (column) {
    case "code":
      return r.code;
    case "title":
      return r.title;
    case "total":
      return r.estimatedTotal;
    case "status":
      return REQUISITION_STATUS_LABEL[r.status];
    case "raised":
      return r.createdAt;
    case "next":
      return Date.parse(r.waitingSince) - (r.urgent ? 1e14 : 0);
    default:
      return null;
  }
}
