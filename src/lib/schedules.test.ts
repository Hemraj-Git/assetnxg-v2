import { describe, expect, it } from "vitest";
import { addInterval, firstDueProblem, latestFirstDue, suggestFirstDue } from "./schedules";

const today = "2026-11-18";

describe("addInterval (as the database counts the next job)", () => {
  it("adds one interval", () => {
    expect(addInterval("2026-11-18", "weekly")).toBe("2026-11-25");
    expect(addInterval("2026-11-18", "monthly")).toBe("2026-12-18");
    expect(addInterval("2026-11-18", "quarterly")).toBe("2027-02-18");
    expect(addInterval("2026-11-18", "half_yearly")).toBe("2027-05-18");
    expect(addInterval("2026-11-18", "annually")).toBe("2027-11-18");
  });
  it("clamps to the month's end", () => {
    expect(addInterval("2026-01-31", "monthly")).toBe("2026-02-28");
    expect(addInterval("2028-02-29", "annually")).toBe("2029-02-28");
  });
});

describe("suggestFirstDue", () => {
  it("uses the installation date while it's still ahead", () => {
    expect(suggestFirstDue({ installationDate: "2026-12-01", lastServicedOn: null }, "monthly", today)).toBe("2026-12-01");
  });
  it("falls back to today for older assets", () => {
    expect(suggestFirstDue({ installationDate: "2024-03-12", lastServicedOn: null }, "monthly", today)).toBe(today);
    expect(suggestFirstDue({ installationDate: null, lastServicedOn: null }, "monthly", today)).toBe(today);
  });
  it("counts from the last service for legacy assets, so they don't start overdue", () => {
    expect(suggestFirstDue({ installationDate: "2020-01-01", lastServicedOn: "2026-10-30" }, "quarterly", today)).toBe("2027-01-30");
    expect(suggestFirstDue({ installationDate: "2020-01-01", lastServicedOn: "2025-01-01" }, "quarterly", today)).toBe(today);
  });
  it("never suggests more than 2 years ahead", () => {
    expect(suggestFirstDue({ installationDate: "2030-01-01", lastServicedOn: null }, "annually", today)).toBe(latestFirstDue(today));
  });
});

describe("firstDueProblem", () => {
  it("allows today to 2 years ahead", () => {
    expect(firstDueProblem(today, today)).toBeNull();
    expect(firstDueProblem("2028-11-18", today)).toBeNull();
    expect(firstDueProblem("2026-11-17", today)).toMatch(/before today/);
    expect(firstDueProblem("2028-11-19", today)).toMatch(/within 2 years/);
  });
});
