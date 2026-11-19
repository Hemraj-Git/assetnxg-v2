import { describe, expect, it } from "vitest";
import { cleaningFor, draftProblems, expectedBackText, floorText, jobDateText, preventiveLock, taskCounts, tasksFor, type FieldJob } from "./field-jobs";

const today = "2026-11-19";
const job = (over: Partial<FieldJob>): FieldJob => ({
  kind: "preventive",
  status: "scheduled",
  dueOn: today,
  priority: "medium",
  completedAt: null,
  repeats: null,
  ...over,
});

describe("jobDateText", () => {
  it("reads like the card says it", () => {
    expect(jobDateText({ status: "scheduled", dueOn: today }, today)).toEqual({ text: "Due today", overdue: false });
    expect(jobDateText({ status: "in_progress", dueOn: "2026-11-20" }, today)).toEqual({ text: "Due tomorrow", overdue: false });
    expect(jobDateText({ status: "scheduled", dueOn: "2026-11-25" }, today).text).toBe("Due 25-11-2026");
    expect(jobDateText({ status: "scheduled", dueOn: "2026-11-17" }, today)).toEqual({ text: "Overdue by 2 days · was due 17-11-2026", overdue: true });
    expect(jobDateText({ status: "completed", dueOn: today, completedOn: "2026-11-18" }, today).text).toBe("Completed 18-11-2026");
  });
});

describe("preventiveLock", () => {
  it("locks a preventive job before its Can start from date", () => {
    expect(preventiveLock(job({ dueOn: "2026-12-10", repeats: "monthly" }), today)).toBe("2026-12-03");
    expect(preventiveLock(job({ dueOn: "2026-11-25", repeats: "monthly" }), today)).toBeNull();
    expect(preventiveLock(job({ kind: "corrective", dueOn: "2026-12-10" }), today)).toBeNull();
    expect(preventiveLock(job({ status: "completed", dueOn: "2026-12-10", repeats: "monthly" }), today)).toBeNull();
  });
});

describe("lists", () => {
  const list = [
    job({ dueOn: "2026-11-20", priority: "low" }),
    job({ kind: "corrective", dueOn: "2026-11-20", priority: "critical" }),
    job({ dueOn: "2026-11-15" }),
    job({ status: "completed", completedAt: "2026-11-18T05:00:00Z" }),
    job({ status: "completed", completedAt: "2026-11-19T05:00:00Z" }),
  ];
  it("counts and orders open work: overdue first, then urgency", () => {
    expect(taskCounts(list)).toEqual({ open: 3, preventive: 2, corrective: 1, completed: 2 });
    expect(tasksFor(list, "all").map((j) => [j.dueOn, j.priority])).toEqual([
      ["2026-11-15", "medium"],
      ["2026-11-20", "critical"],
      ["2026-11-20", "low"],
    ]);
    expect(tasksFor(list, "completed")[0].completedAt).toBe("2026-11-19T05:00:00Z");
  });
  it("cleaning filters by status", () => {
    const hk = [job({ kind: "housekeeping" }), job({ kind: "housekeeping", status: "in_progress" })];
    expect(cleaningFor(hk, "in_progress")).toHaveLength(1);
    expect(cleaningFor(hk, "open")).toHaveLength(2);
  });
});

describe("draftProblems", () => {
  const base = { kind: "corrective" as const, doneBy: "in_house" as const, startPhoto: "", completionPhoto: "", vendorId: "", vendorTicketNo: "", solution: "", uploading: 0, failed: 0, stillOut: null };
  it("in-house breakdown needs the on-site and after-repair photos and the fix", () => {
    expect(draftProblems(base, "complete").map((p) => p.field)).toEqual(["startPhoto", "solution", "completionPhoto"]);
    expect(draftProblems(base, "progress")).toEqual([]);
  });
  it("a vendor job needs the vendor, then their job no.", () => {
    expect(draftProblems({ ...base, doneBy: "vendor" }, "progress").map((p) => p.field)).toEqual(["vendorId"]);
    expect(draftProblems({ ...base, doneBy: "vendor", vendorId: "v", solution: "Fixed" }, "complete").map((p) => p.field)).toEqual(["vendorTicketNo"]);
  });
  it("cleaning needs the after photo; uploads and parts still out block", () => {
    expect(draftProblems({ ...base, kind: "housekeeping" }, "complete").map((p) => p.field)).toEqual(["completionPhoto"]);
    expect(draftProblems({ ...base, uploading: 1, stillOut: "Still out" }, "complete").map((p) => p.field)).toEqual(["photos", "startPhoto", "solution", "completionPhoto", "outsideRepair"]);
  });
});

describe("words", () => {
  it("expected back and floors", () => {
    expect(expectedBackText("2026-11-26", today)).toEqual({ text: "Expected back 26-11-2026 (in 7 days)", late: false });
    expect(expectedBackText("2026-11-17", today)).toEqual({ text: "Expected back 17-11-2026 (2 days late)", late: true });
    expect(floorText("2")).toBe("Floor 2");
    expect(floorText("Ground")).toBe("Ground floor");
    expect(floorText("3rd Floor")).toBe("3rd Floor");
  });
});
