import { describe, expect, it } from "vitest";
import { canSendFromJob, repairState, repairTimeText, repairWhat } from "./outside-repairs";

const out = (expectedBackOn: string) => ({ status: "out" as const, sentOn: "2026-11-10", expectedBackOn, returnedOn: null });

describe("repairState", () => {
  it("is Out until the expected date has passed, then Overdue", () => {
    expect(repairState(out("2026-11-19"), "2026-11-19")).toBe("out");
    expect(repairState(out("2026-11-18"), "2026-11-19")).toBe("overdue");
  });
  it("is Back once returned, even late", () => {
    expect(repairState({ status: "returned", expectedBackOn: "2026-11-01" }, "2026-11-19")).toBe("returned");
  });
});

describe("repairTimeText", () => {
  it("counts days left or late", () => {
    expect(repairTimeText(out("2026-11-19"), "2026-11-19")).toBe("Due back today");
    expect(repairTimeText(out("2026-11-20"), "2026-11-19")).toBe("Back in 1 day");
    expect(repairTimeText(out("2026-11-26"), "2026-11-19")).toBe("Back in 7 days");
    expect(repairTimeText(out("2026-11-18"), "2026-11-19")).toBe("1 day late");
    expect(repairTimeText(out("2026-11-15"), "2026-11-19")).toBe("4 days late");
  });
  it("says how long a returned one was away", () => {
    const back = { status: "returned" as const, sentOn: "2026-11-10", expectedBackOn: "2026-11-15" };
    expect(repairTimeText({ ...back, returnedOn: "2026-11-10" }, "2026-11-19")).toBe("Back the same day");
    expect(repairTimeText({ ...back, returnedOn: "2026-11-11" }, "2026-11-19")).toBe("Away 1 day");
    expect(repairTimeText({ ...back, returnedOn: "2026-11-17" }, "2026-11-19")).toBe("Away 7 days");
  });
});

describe("repairWhat", () => {
  it("names the part, or the asset for a whole-asset repair", () => {
    expect(repairWhat({ scope: "component", componentName: "Compressor", assetName: "AC 1" })).toBe("Compressor");
    expect(repairWhat({ scope: "complete_asset", componentName: null, assetName: "AC 1" })).toBe("AC 1");
    expect(repairWhat({ scope: "complete_asset", componentName: null, assetName: null })).toBe("The asset");
  });
});

describe("canSendFromJob", () => {
  it("allows open preventive and corrective jobs only", () => {
    expect(canSendFromJob({ kind: "corrective", status: "in_progress" })).toBe(true);
    expect(canSendFromJob({ kind: "preventive", status: "scheduled" })).toBe(true);
    expect(canSendFromJob({ kind: "housekeeping", status: "scheduled" })).toBe(false);
    expect(canSendFromJob({ kind: "corrective", status: "completed" })).toBe(false);
    expect(canSendFromJob({ kind: "corrective", status: "cancelled" })).toBe(false);
  });
});
