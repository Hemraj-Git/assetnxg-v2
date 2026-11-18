import { describe, expect, it } from "vitest";
import { GRID_SLOTS, expandDates, shownStatus, slotLabel, slotStarted, slotsText } from "./reservations";

const today = "2026-11-19"; // a Thursday

describe("slots", () => {
  it("labels hours and runs", () => {
    expect(slotLabel(9)).toBe("09:00–10:00");
    expect(slotsText([10, 9, 14, 11])).toBe("09:00–12:00, 14:00–15:00");
    expect(GRID_SLOTS[0]).toBe(7);
    expect(GRID_SLOTS.at(-1)).toBe(21);
  });
  it("a slot that has started today, or any past day, can't be booked", () => {
    expect(slotStarted(today, 10, today, 10)).toBe(true);
    expect(slotStarted(today, 11, today, 10)).toBe(false);
    expect(slotStarted("2026-11-18", 22, today, 1)).toBe(true);
    expect(slotStarted("2026-11-20", 0, today, 23)).toBe(false);
  });
});

describe("shownStatus", () => {
  const r = (bookedOn: string, slotHour: number) => ({ status: "confirmed" as const, bookedOn, slotHour });
  it("shows Completed once the hour is over", () => {
    expect(shownStatus(r(today, 9), today, 10)).toBe("completed");
    expect(shownStatus(r(today, 10), today, 10)).toBe("confirmed");
    expect(shownStatus(r("2026-11-18", 21), today, 0)).toBe("completed");
    expect(shownStatus(r("2026-11-20", 9), today, 23)).toBe("confirmed");
  });
  it("keeps Cancelled", () => {
    expect(shownStatus({ status: "cancelled", bookedOn: "2026-11-18", slotHour: 9 }, today, 10)).toBe("cancelled");
  });
});

describe("expandDates", () => {
  it("one day, or the chosen weekdays in a range", () => {
    expect(expandDates(today, null, new Set())).toEqual([today]);
    expect(expandDates(today, "2026-11-21", new Set())).toEqual(["2026-11-19", "2026-11-20", "2026-11-21"]);
    // Mondays and Thursdays from Thu 19-11 to Mon 30-11
    expect(expandDates(today, "2026-11-30", new Set([1, 4]))).toEqual(["2026-11-19", "2026-11-23", "2026-11-26", "2026-11-30"]);
  });
  it("refuses backwards ranges, empty results and too many dates", () => {
    expect(expandDates(today, "2026-11-18", new Set())).toEqual({ error: "The last date is before the first." });
    expect(expandDates(today, "2026-11-20", new Set([0]))).toEqual({ error: "None of the chosen weekdays fall in those dates." });
    expect(expandDates(today, "2027-03-01", new Set())).toMatchObject({ error: expect.stringContaining("up to 62") });
  });
});
