import { describe, expect, it } from "vitest";
import type { RepairRow } from "./data";
import { inRepairView, parseRepairView, repairSearchText, repairSortValue, repairViewCounts, spentThisYear } from "./repairs-table";

const today = "2026-11-19";
const row = (over: Partial<RepairRow>): RepairRow => ({
  id: "1",
  code: "OSR-2026-0001",
  jobId: "j1",
  jobCode: "WO-2026-0004",
  jobTitle: "Compressor noise",
  assetCode: "AST-0007",
  assetName: "Split AC 1",
  scope: "component",
  componentName: "Compressor",
  fault: "Grinding noise",
  sentBy: "technician",
  vendorId: "v1",
  vendorName: "Cool Air Workshop",
  sentOn: "2026-11-10",
  expectedBackOn: "2026-11-20",
  dispatchRef: "GP-0042",
  vendorRef: null,
  estimatedCost: 3000,
  hasDispatchPhoto: false,
  status: "out",
  returnedOn: null,
  outcome: null,
  actualCost: null,
  returnRemarks: null,
  hasReturnPhoto: false,
  recordedByName: "Asha",
  returnedByName: null,
  overdueNotified: false,
  ...over,
});

const late = row({ id: "2", expectedBackOn: "2026-11-15" });
const back = row({ id: "3", status: "returned", returnedOn: "2026-11-12", outcome: "repaired", actualCost: 3200 });
const backLastYear = row({ id: "4", status: "returned", sentOn: "2025-12-01", returnedOn: "2025-12-20", outcome: "replaced", actualCost: 900 });
const rows = [row({}), late, back, backLastYear];

describe("repair views", () => {
  it("Out includes overdue ones; Back only returned ones", () => {
    expect(inRepairView(late, "out", today)).toBe(true);
    expect(inRepairView(late, "overdue", today)).toBe(true);
    expect(inRepairView(row({}), "overdue", today)).toBe(false);
    expect(inRepairView(back, "out", today)).toBe(false);
    expect(repairViewCounts(rows, today)).toEqual({ out: 2, overdue: 1, returned: 2, all: 4 });
  });
  it("defaults to Out and ignores unknown views", () => {
    expect(parseRepairView({})).toBe("out");
    expect(parseRepairView({ view: "returned" })).toBe("returned");
    expect(parseRepairView({ view: "x" })).toBe("out");
  });
});

describe("spentThisYear", () => {
  it("adds actual costs of repairs back in this year only", () => {
    expect(spentThisYear(rows, today)).toBe(3200);
  });
});

describe("repair search and sort", () => {
  it("finds by part, vendor, job and gate pass", () => {
    const t = repairSearchText(row({}));
    for (const s of ["Compressor", "Cool Air", "WO-2026-0004", "GP-0042", "AST-0007"]) expect(t).toContain(s);
  });
  it("sorts overdue first by status, and by return date once back", () => {
    expect(repairSortValue(late, "status", today)).toBeLessThan(repairSortValue(row({}), "status", today) as number);
    expect(repairSortValue(back, "back", today)).toBe("2026-11-12");
    expect(repairSortValue(row({ scope: "complete_asset", componentName: null }), "what", today)).toBe("Split AC 1");
  });
});
