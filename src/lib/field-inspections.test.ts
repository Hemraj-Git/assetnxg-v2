import { describe, expect, it } from "vitest";
import { inspectionCounts, inspectionLock, inspectionProblems, inspectionsFor, type FieldInspection } from "./field-inspections";

const today = "2026-11-19";
const insp = (over: Partial<FieldInspection>): FieldInspection => ({ status: "scheduled", result: null, dueOn: today, completedAt: null, repeats: null, ...over });

describe("inspection lists", () => {
  const list = [
    insp({ dueOn: "2026-11-25" }),
    insp({ dueOn: "2026-11-10" }),
    insp({ status: "completed", result: "pass", completedAt: "2026-11-18T05:00:00Z" }),
    insp({ status: "completed", result: "fail", completedAt: "2026-11-17T05:00:00Z" }),
  ];
  it("counts to do, overdue, passed and defects; orders them", () => {
    expect(inspectionCounts(list, today)).toEqual({ todo: 2, overdue: 1, passed: 1, defects: 1 });
    expect(inspectionsFor(list, "todo").map((i) => i.dueOn)).toEqual(["2026-11-10", "2026-11-25"]);
    expect(inspectionsFor(list, "defects")).toHaveLength(1);
  });
  it("locks one before its Can start from date", () => {
    expect(inspectionLock(insp({ dueOn: "2026-12-10", repeats: "monthly" }), today)).toBe("2026-12-03");
    expect(inspectionLock(insp({ dueOn: "2026-11-20", repeats: "monthly" }), today)).toBeNull();
  });
});

describe("inspectionProblems", () => {
  const items = [
    { key: "p", text: "Pressure", mandatory: true, photoRequired: true, instructions: null },
    { key: "s", text: "Pin", mandatory: true, photoRequired: false, instructions: null },
  ];
  it("needs both photos, required answers, what is wrong, and checkpoint photos", () => {
    const base = { items, answers: {}, photos: {}, startPhoto: false, endPhoto: false, uploading: 0, failed: 0 };
    expect(inspectionProblems(base).map((p) => p.field)).toEqual(["start", "p", "s", "end"]);
    expect(
      inspectionProblems({ ...base, startPhoto: true, endPhoto: true, answers: { p: { value: "pass" }, s: { value: "fail" } } }).map((p) => p.message),
    ).toEqual(["Take the photo for this checkpoint.", "Say what is wrong."]);
    expect(inspectionProblems({ ...base, startPhoto: true, endPhoto: true, answers: { p: { value: "na" }, s: { value: "pass" } } })).toEqual([]);
  });
});
