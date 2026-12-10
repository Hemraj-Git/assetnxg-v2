import { describe, expect, it } from "vitest";
import { canStartFrom, displayCode, dueText, isOverdue, kindsFor, parseParts, partsText, startWindow } from "./work-orders";

describe("canStartFrom (mirrors the database)", () => {
  it("opens the window before the due date by interval", () => {
    expect(canStartFrom("2026-12-20", "weekly")).toBe("2026-12-19");
    expect(canStartFrom("2026-12-20", "monthly")).toBe("2026-12-13");
    expect(canStartFrom("2026-12-20", "quarterly")).toBe("2026-12-05");
    expect(canStartFrom("2026-12-20", "half_yearly")).toBe("2026-11-20");
    expect(canStartFrom("2026-12-20", "annually")).toBe("2026-10-20");
  });
  it("clamps month ends like Postgres", () => {
    expect(canStartFrom("2026-05-31", "half_yearly")).toBe("2026-04-30");
    expect(canStartFrom("2027-04-30", "annually")).toBe("2027-02-28");
    expect(canStartFrom("2026-01-15", "annually")).toBe("2025-11-15");
  });
  it("one-off jobs have no window", () => {
    expect(canStartFrom("2026-12-20", null)).toBeNull();
  });
});

describe("overdue and due text", () => {
  const today = "2026-11-18";
  it("is overdue only when open and past due", () => {
    expect(isOverdue("2026-11-17", "scheduled", today)).toBe(true);
    expect(isOverdue("2026-11-17", "in_progress", today)).toBe(true);
    expect(isOverdue("2026-11-17", "completed", today)).toBe(false);
    expect(isOverdue("2026-11-18", "scheduled", today)).toBe(false);
  });
  it("says when it's due in plain words", () => {
    expect(dueText("2026-11-18", "scheduled", today)).toBe("Due today");
    expect(dueText("2026-11-19", "scheduled", today)).toBe("Due tomorrow");
    expect(dueText("2026-11-21", "scheduled", today)).toBe("Due in 3 days");
    expect(dueText("2026-11-17", "in_progress", today)).toBe("Overdue by 1 day");
    expect(dueText("2026-11-16", "scheduled", today)).toBe("Overdue by 2 days");
    expect(dueText("2026-11-16", "cancelled", today)).toBe("");
  });
});

describe("display and modules", () => {
  it("shows Pending Assignment until numbered", () => {
    expect(displayCode(null)).toBe("Pending Assignment");
    expect(displayCode("WO-CR-2026-0001")).toBe("WO-CR-2026-0001");
  });
  it("offers only the kinds whose module is on", () => {
    expect(kindsFor(["maintenance"])).toEqual(["preventive", "corrective"]);
    expect(kindsFor(["housekeeping"])).toEqual(["housekeeping"]);
  });
});

describe("parts used", () => {
  it("reads lines with optional quantities", () => {
    expect(parseParts("R32 gas × 1\nCapacitor x2; Fuse")).toEqual([
      { name: "R32 gas", qty: 1 },
      { name: "Capacitor", qty: 2 },
      { name: "Fuse", qty: 1 },
    ]);
    expect(parseParts("  \n")).toEqual([]);
  });
  it("refuses silly quantities", () => {
    expect(parseParts("Bolt × 0")).toEqual({ error: "Check the quantity for “Bolt”." });
  });
  it("shows them back as text", () => {
    expect(partsText([{ name: "R32 gas", qty: 1 }, { name: "Capacitor", qty: 2 }])).toBe("R32 gas; Capacitor × 2");
    expect(partsText(null)).toBe("");
  });
});

describe("startWindow (the lists' Can start from column, 09-12-2026)", () => {
  const today = "2026-12-10";
  it("is open once the day has come, else says when", () => {
    expect(startWindow("2026-12-15", "monthly", "scheduled", today)).toEqual({ from: "2026-12-08", note: "Open now", open: true });
    expect(startWindow("2026-12-18", "monthly", "scheduled", today)).toEqual({ from: "2026-12-11", note: "Opens tomorrow", open: false });
    expect(startWindow("2027-01-01", "monthly", "scheduled", today)).toEqual({ from: "2026-12-25", note: "Opens in 15 days", open: false });
  });
  it("only the date once started or done; nothing for one-off work", () => {
    expect(startWindow("2026-12-15", "monthly", "completed", today)).toEqual({ from: "2026-12-08", note: null, open: false });
    expect(startWindow("2026-12-15", null, "scheduled", today)).toBeNull();
  });
});
