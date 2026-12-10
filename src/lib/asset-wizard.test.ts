import { describe, expect, it } from "vitest";
import {
  addMonths,
  coverEnd,
  coverMonths,
  coverProblems,
  customDueProblem,
  dueFromInstallation,
  dueFromToday,
  firstDueFor,
  purchaseDateProblems,
} from "./asset-wizard";

const TODAY = "2026-12-10";

describe("purchaseDateProblems", () => {
  it("accepts empty dates and good ones", () => {
    expect(purchaseDateProblems("", "", TODAY)).toEqual({});
    expect(purchaseDateProblems("01-01-2026", "21-03-2026", TODAY)).toEqual({});
    expect(purchaseDateProblems("10-12-2026", "10-12-2026", TODAY)).toEqual({});
  });
  it("refuses future dates", () => {
    expect(purchaseDateProblems("11-12-2026", "", TODAY).purchase_date).toMatch(/after today/);
    expect(purchaseDateProblems("", "11-12-2026", TODAY).installation_date).toMatch(/after today/);
  });
  it("refuses an installation before the purchase", () => {
    expect(purchaseDateProblems("05-12-2026", "01-12-2026", TODAY).installation_date).toBe("It can't be before the purchase date (05-12-2026).");
  });
  it("refuses dates that aren't real", () => {
    expect(purchaseDateProblems("31-02-2026", "1-2", TODAY)).toEqual({
      purchase_date: "Enter the date as DD-MM-YYYY.",
      installation_date: "Enter the date as DD-MM-YYYY.",
    });
  });
});

describe("warranty length", () => {
  it("knows the fixed lengths and custom ones", () => {
    expect(coverMonths("6m", "", "months")).toBe(6);
    expect(coverMonths("3y", "", "months")).toBe(36);
    expect(coverMonths("custom", "18", "months")).toBe(18);
    expect(coverMonths("custom", "5", "years")).toBe(60);
    expect(coverMonths("custom", "0", "years")).toBeNull();
    expect(coverMonths("custom", "x", "months")).toBeNull();
    expect(coverMonths("custom", "51", "years")).toBeNull();
  });
  it("ends the day before the same date after the length", () => {
    expect(coverEnd("2026-01-01", 12)).toBe("2026-12-31");
    expect(coverEnd("2026-03-15", 6)).toBe("2026-09-14");
    expect(coverEnd("2026-08-31", 6)).toBe("2027-02-27");
    expect(coverEnd("2024-02-29", 12)).toBe("2025-02-27");
  });
  it("adds months, clamped to the month's end", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2026-12-10", -2)).toBe("2026-10-10");
  });
});

describe("coverProblems", () => {
  it("needs both dates, end not before start", () => {
    expect(coverProblems("", "", null)).toEqual({ startsOn: "Enter the start date.", endsOn: "Enter the end date." });
    expect(coverProblems("01-01-2026", "31-12-2025").endsOn).toBe("It can't end before it starts.");
    expect(coverProblems("01-01-2026", "01-01-2026")).toEqual({});
  });
  it("an extended warranty starts after the warranty ends", () => {
    expect(coverProblems("31-12-2026", "30-12-2027", "2026-12-31").startsOn).toBe("It must start after the warranty ends (31-12-2026).");
    expect(coverProblems("01-01-2027", "31-12-2027", "2026-12-31")).toEqual({});
  });
});

describe("first due dates", () => {
  it("from the installation: the next day in its cycle not passed (owner's example)", () => {
    expect(dueFromInstallation("2026-12-01", "monthly", TODAY)).toBe("2027-01-01");
    expect(dueFromInstallation("2026-12-10", "weekly", TODAY)).toBe("2026-12-17");
    expect(dueFromInstallation("2026-03-21", "quarterly", TODAY)).toBe("2026-12-21");
    expect(dueFromInstallation("2026-01-31", "monthly", TODAY)).toBe("2026-12-31");
    expect(dueFromInstallation("2025-12-10", "annually", TODAY)).toBe("2026-12-10");
  });
  it("from the installation: nothing without one", () => {
    expect(dueFromInstallation(null, "monthly", TODAY)).toBeNull();
  });
  it("from today: one interval on", () => {
    expect(dueFromToday(TODAY, "monthly")).toBe("2027-01-10");
    expect(dueFromToday(TODAY, "annually")).toBe("2027-12-10");
    expect(dueFromToday(TODAY, "weekly")).toBe("2026-12-17");
  });
  it("custom: today to 2 years ahead", () => {
    expect(customDueProblem("10-12-2026", TODAY)).toBeNull();
    expect(customDueProblem("09-12-2026", TODAY)).toBe("It can't be before today.");
    expect(customDueProblem("11-12-2028", TODAY)).toMatch(/within 2 years/);
    expect(customDueProblem("", TODAY)).toBe("Enter the first due date.");
  });
  it("firstDueFor picks by mode", () => {
    const o = { installationIso: "2026-12-01", repeats: "monthly" as const, today: TODAY, custom: "15-01-2027" };
    expect(firstDueFor("installation", o)).toBe("2027-01-01");
    expect(firstDueFor("today", o)).toBe("2027-01-10");
    expect(firstDueFor("custom", o)).toBe("2027-01-15");
    expect(firstDueFor("custom", { ...o, custom: "" })).toBeNull();
  });
});
