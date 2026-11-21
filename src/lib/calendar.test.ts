import { describe, expect, it } from "vitest";
import { monthGrid, shiftMonth } from "./calendar";

describe("monthGrid", () => {
  it("starts on the Monday on or before the 1st and covers six weeks", () => {
    const weeks = monthGrid(2026, 10); // November 2026: the 1st is a Sunday
    expect(weeks).toHaveLength(6);
    expect(weeks[0][0]).toEqual({ iso: "2026-10-26", day: 26, inMonth: false });
    expect(weeks[0][6]).toEqual({ iso: "2026-11-01", day: 1, inMonth: true });
    expect(weeks.flat().filter((d) => d.inMonth)).toHaveLength(30);
  });

  it("handles a leap February", () => {
    expect(monthGrid(2028, 1).flat().filter((d) => d.inMonth).at(-1)?.iso).toBe("2028-02-29");
  });
});

describe("shiftMonth", () => {
  it("crosses years both ways", () => {
    expect(shiftMonth(2026, 11, 1)).toEqual({ year: 2027, month: 0 });
    expect(shiftMonth(2026, 0, -1)).toEqual({ year: 2025, month: 11 });
  });
});
