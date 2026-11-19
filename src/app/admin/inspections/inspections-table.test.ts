import { describe, expect, it } from "vitest";
import type { InspectionRow } from "./data";
import { inspectionSearchText, inspectionViewCounts, parseInspectionView } from "./inspections-table";

const today = "2026-11-19";
const row = (over: Partial<InspectionRow>): InspectionRow => ({
  id: "1",
  code: "INSP-2026-0001",
  title: "Fire extinguisher monthly",
  assetId: null,
  assetCode: "AST-0007",
  assetName: "Extinguisher 1",
  place: "Lab 204 · Block A",
  templateTitle: "Fire extinguisher monthly",
  templateVersion: 1,
  repeats: "monthly",
  scheduled: true,
  dueOn: today,
  assignedTo: null,
  assigneeName: null,
  instructions: null,
  remarks: null,
  status: "scheduled",
  result: null,
  checklist: [],
  answers: {},
  hasStartPhoto: false,
  hasEndPhoto: false,
  photos: { start: null, end: null },
  startedAt: null,
  completedAt: null,
  cancelReason: null,
  correctiveJob: null,
  ...over,
});

describe("inspection views", () => {
  it("defaults to open", () => {
    expect(parseInspectionView({})).toBe("open");
    expect(parseInspectionView({ view: "failed" })).toBe("failed");
  });

  it("counts each view", () => {
    const rows = [
      row({ id: "a" }),
      row({ id: "b", assignedTo: "u", assigneeName: "Ravi", dueOn: "2026-11-15" }),
      row({ id: "c", status: "completed", result: "pass" }),
      row({ id: "d", status: "completed", result: "fail" }),
      row({ id: "e", status: "cancelled" }),
    ];
    expect(inspectionViewCounts(rows, today)).toEqual({ open: 2, overdue: 1, unassigned: 1, completed: 2, failed: 1, cancelled: 1, all: 5 });
  });

  it("finds by asset, inspector and result", () => {
    const text = inspectionSearchText(row({ assigneeName: "Ravi", status: "completed", result: "fail" }));
    expect(text).toContain("AST-0007");
    expect(text).toContain("Ravi");
    expect(text).toContain("Fail");
  });
});
