import { OUTCOME_LABEL, REPAIR_STATE_LABEL, repairState, repairWhat } from "@/lib/outside-repairs";
import type { TableDefaults } from "@/lib/table-params";
import type { RepairRow } from "./data";

// The outside repairs register: views, search and sort. Shared by the
// server page and the table.

export const REPAIRS_TABLE: TableDefaults = {
  sortable: ["code", "what", "vendor", "sent", "back", "status"],
  sort: "back",
  dir: "asc",
};

export type RepairView = "out" | "overdue" | "returned" | "all";
export const REPAIR_VIEWS: RepairView[] = ["out", "overdue", "returned", "all"];
export const REPAIR_VIEW_LABEL: Record<RepairView, string> = { out: "Out", overdue: "Overdue", returned: "Back", all: "All" };

export function parseRepairView(query: Record<string, string | string[] | undefined>): RepairView {
  const v = query.view;
  return typeof v === "string" && (REPAIR_VIEWS as string[]).includes(v) ? (v as RepairView) : "out";
}

/** "Out" lists everything still away, overdue ones included. */
export function inRepairView(r: RepairRow, view: RepairView, today: string): boolean {
  const state = repairState(r, today);
  switch (view) {
    case "out":
      return state !== "returned";
    case "overdue":
      return state === "overdue";
    case "returned":
      return state === "returned";
    default:
      return true;
  }
}

export function repairViewCounts(rows: readonly RepairRow[], today: string): Record<RepairView, number> {
  const out = { out: 0, overdue: 0, returned: 0, all: rows.length };
  for (const r of rows) for (const v of ["out", "overdue", "returned"] as const) if (inRepairView(r, v, today)) out[v] += 1;
  return out;
}

/** Actual cost of the repairs back this year (IST year of `today`). */
export function spentThisYear(rows: readonly RepairRow[], today: string): number {
  const year = today.slice(0, 4);
  return rows.reduce((sum, r) => (r.status === "returned" && r.returnedOn?.startsWith(year) ? sum + (r.actualCost ?? 0) : sum), 0);
}

const STATE_ORDER = { overdue: 0, out: 1, returned: 2 } as const;

export function repairSearchText(r: RepairRow): string {
  return [
    r.code,
    repairWhat(r),
    r.assetCode ?? "",
    r.assetName ?? "",
    r.vendorName,
    r.jobCode ?? "",
    r.fault ?? "",
    r.dispatchRef ?? "",
    r.vendorRef ?? "",
    r.outcome ? OUTCOME_LABEL[r.outcome] : "",
  ].join(" ");
}

export function repairSortValue(r: RepairRow, column: string, today = ""): string | number | null {
  switch (column) {
    case "code":
      return r.code;
    case "what":
      return repairWhat(r);
    case "vendor":
      return r.vendorName;
    case "sent":
      return r.sentOn;
    case "back":
      return r.returnedOn ?? r.expectedBackOn;
    case "status":
      return today ? STATE_ORDER[repairState(r, today)] : r.status;
    default:
      return null;
  }
}

export const repairStateLabel = (r: RepairRow, today: string) => REPAIR_STATE_LABEL[repairState(r, today)];
