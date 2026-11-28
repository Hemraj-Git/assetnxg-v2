import { describe, expect, it } from "vitest";
import { byDepartment, lineValue, spendByMonth, type AnalyticsPoLine, type AnalyticsRequisition } from "@/lib/procurement-analytics";

const req = (id: string, department: string, status: string, createdOn: string, closedOn: string | null = null, urgent = false): AnalyticsRequisition => ({
  id,
  department,
  status,
  urgent,
  createdOn,
  closedOn,
});

describe("byDepartment", () => {
  const reqs = [
    req("1", "Workshop", "completed", "2026-11-01", "2026-11-11"),
    req("2", "Workshop", "completed", "2026-11-02", "2026-11-06", true),
    req("3", "Workshop", "rejected", "2026-11-03"),
    req("4", "Library", "ordered", "2026-11-04"),
    req("5", "Library", "draft", "2026-11-05"),
  ];
  const lines: AnalyticsPoLine[] = [
    { department: "Workshop", itemType: "asset", value: 113280, sentOn: "2026-11-05" },
    { department: "Workshop", itemType: "consumable", value: 13921.25, sentOn: "2026-11-06" },
    { department: "Library", itemType: "service", value: 10030, sentOn: "2026-11-07" },
  ];
  const rows = byDepartment(reqs, lines);

  it("counts requests by outcome per department, leaving drafts out", () => {
    expect(rows.find((r) => r.department === "Workshop")).toMatchObject({ raised: 3, completed: 2, rejected: 1, open: 0, urgent: 1 });
    expect(rows.find((r) => r.department === "Library")).toMatchObject({ raised: 1, open: 1 });
  });
  it("adds the spend by what was bought, and sorts by spend", () => {
    expect(rows[0]).toMatchObject({ department: "Workshop", asset: 113280, consumable: 13921.25, service: 0, total: 127201.25 });
    expect(rows[1]).toMatchObject({ department: "Library", service: 10030, total: 10030 });
  });
  it("averages days from raised to completed", () => {
    expect(rows[0].avgDays).toBe(7);
    expect(rows[1].avgDays).toBeNull();
  });
});

describe("spendByMonth", () => {
  it("adds up per department and month, in month order", () => {
    const out = spendByMonth([
      { department: "Workshop", itemType: "asset", value: 100, sentOn: "2026-11-05" },
      { department: "Workshop", itemType: "service", value: 50, sentOn: "2026-11-20" },
      { department: "Workshop", itemType: "asset", value: 30, sentOn: "2026-10-02" },
    ]);
    expect(out).toEqual([
      { department: "Workshop", month: "2026-10", asset: 30, consumable: 0, service: 0, total: 30 },
      { department: "Workshop", month: "2026-11", asset: 100, consumable: 0, service: 50, total: 150 },
    ]);
  });
});

describe("lineValue", () => {
  it("adds GST to the line", () => {
    expect(lineValue(96000, 18)).toBe(113280);
    expect(lineValue(13921.25, 0)).toBe(13921.25);
  });
});
