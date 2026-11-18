import { describe, expect, it } from "vitest";
import { parseSlaHour, readSlaHours, requestModule, slaBreached, slaText } from "./service-requests";

const now = new Date("2026-11-18T10:00:00Z");

describe("SLA wording", () => {
  it("counts down and then up", () => {
    expect(slaText("2026-11-18T13:00:00Z", "open", now)).toBe("Due in 3 h");
    expect(slaText("2026-11-18T10:20:00Z", "in_progress", now)).toBe("Due in 20 min");
    expect(slaText("2026-11-18T08:00:00Z", "open", now)).toBe("Overdue by 2 h");
    expect(slaText("2026-11-15T10:00:00Z", "open", now)).toBe("Overdue by 3 days");
  });
  it("says nothing once resolved or closed", () => {
    expect(slaText("2026-11-15T10:00:00Z", "resolved", now)).toBe("");
    expect(slaText("2026-11-15T10:00:00Z", "closed", now)).toBe("");
  });
  it("breached only when active and past the deadline", () => {
    expect(slaBreached("2026-11-18T09:59:00Z", "open", now)).toBe(true);
    expect(slaBreached("2026-11-18T09:59:00Z", "resolved", now)).toBe(false);
    expect(slaBreached("2026-11-18T10:01:00Z", "open", now)).toBe(false);
  });
});

describe("settings and modules", () => {
  it("reads the client's hours, falling back to 4/12/24/48", () => {
    expect(readSlaHours({ critical: 2, high: 8, medium: 24, low: 72 })).toEqual({ critical: 2, high: 8, medium: 24, low: 72 });
    expect(readSlaHours(null)).toEqual({ critical: 4, high: 12, medium: 24, low: 48 });
  });
  it("checks hours from the form", () => {
    expect(parseSlaHour("6", "Critical")).toBe(6);
    expect(parseSlaHour("0", "Critical")).toEqual({ error: "Hours for Critical must be between 1 and 720 (30 days)." });
    expect(parseSlaHour("1.5", "High")).toEqual({ error: "Enter the hours for High as a whole number." });
  });
  it("maps kinds to modules", () => {
    expect(requestModule("cleaning")).toBe("housekeeping");
    expect(requestModule("it_support")).toBe("maintenance");
  });
});
