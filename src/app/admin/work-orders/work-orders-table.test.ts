import { describe, expect, it } from "vitest";
import type { WorkOrderRow } from "./data";
import { applyWorkFilters, parseWorkFilters, viewCounts, workSearchText, workSortValue } from "./work-orders-table";

const today = "2026-11-18";
const row = (over: Partial<WorkOrderRow>): WorkOrderRow => ({
  id: "1",
  code: null,
  kind: "corrective",
  title: "AC not cooling",
  assetId: null,
  assetCode: null,
  assetName: null,
  roomId: null,
  place: "Lab 204 · Block A",
  priority: "medium",
  source: "routine",
  sourceId: null,
  repeats: null,
  templateTitle: null,
  dueOn: today,
  assignedTo: null,
  assigneeName: null,
  status: "scheduled",
  issueLogged: null,
  instructions: null,
  checklist: [],
  responses: {},
  diagnosis: null,
  solution: null,
  technicianRemarks: null,
  partsUsed: [],
  doneBy: "in_house",
  vendor: { name: null, ticketNo: null, techName: null, techPhone: null, serviceOn: null, remarks: null, cost: null },
  hasStartPhoto: false,
  hasCompletionPhoto: false,
  photos: { start: null, completion: null, jobSheet: null },
  startedAt: null,
  completedAt: null,
  cancelReason: null,
  createdAt: "2026-11-18T08:00:00Z",
  ...over,
});

const rows = [
  row({ id: "a" }),
  row({ id: "b", code: "WO-CR-2026-0001", assignedTo: "u1", assigneeName: "Ravi", dueOn: "2026-11-15" }),
  row({ id: "c", code: "WO-CR-2026-0002", assignedTo: "u1", status: "completed" }),
  row({ id: "d", status: "cancelled" }),
];

describe("work order views", () => {
  it("defaults to open and ignores unknown people", () => {
    expect(parseWorkFilters({}, new Set())).toEqual({ view: "open", assignee: null });
    expect(parseWorkFilters({ view: "overdue", assignee: "zz" }, new Set(["u1"]))).toEqual({ view: "overdue", assignee: null });
    expect(parseWorkFilters({ assignee: "none" }, new Set())).toEqual({ view: "open", assignee: "none" });
  });

  it("filters by view and assignee", () => {
    const ids = (f: Parameters<typeof applyWorkFilters>[1]) => applyWorkFilters(rows, f, today).map((r) => r.id);
    expect(ids({ view: "open", assignee: null })).toEqual(["a", "b"]);
    expect(ids({ view: "overdue", assignee: null })).toEqual(["b"]);
    expect(ids({ view: "unassigned", assignee: null })).toEqual(["a"]);
    expect(ids({ view: "all", assignee: "u1" })).toEqual(["b", "c"]);
    expect(ids({ view: "all", assignee: "none" })).toEqual(["a", "d"]);
  });

  it("counts each view", () => {
    expect(viewCounts(rows, today)).toEqual({ open: 2, overdue: 1, unassigned: 1, completed: 1, cancelled: 1, all: 4 });
  });

  it("searches Pending Assignment and the assignee", () => {
    expect(workSearchText(rows[0])).toContain("Pending Assignment");
    expect(workSearchText(rows[1])).toContain("Ravi");
  });

  it("sorts priority by urgency", () => {
    expect(workSortValue(row({ priority: "critical" }), "priority")).toBeLessThan(workSortValue(row({ priority: "low" }), "priority") as number);
  });
});
