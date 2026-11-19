import { describe, expect, it } from "vitest";
import {
  DEFAULT_REMINDER_DAYS,
  contractGroup,
  contractState,
  coverDaysText,
  coverState,
  currentCover,
  expiringSoon,
  needsVendor,
  parseReminderDays,
  reminderDays,
  reminderDaysText,
  reminderSentLabel,
} from "./contracts";

const today = "2026-11-18";
const period = (startsOn: string | null, endsOn: string | null) => ({ startsOn, endsOn });

describe("coverState", () => {
  it("is upcoming before the start date", () => {
    expect(coverState(period("2026-12-01", "2027-11-30"), today).state).toBe("upcoming");
  });

  it("is active, then ends soon within 30 days, then ended", () => {
    expect(coverState(period("2026-01-01", "2027-03-31"), today)).toEqual({ state: "active", daysLeft: 133 });
    expect(coverState(period("2026-01-01", "2026-12-18"), today)).toEqual({ state: "ends_soon", daysLeft: 30 });
    expect(coverState(period("2026-01-01", "2026-11-18"), today)).toEqual({ state: "ends_soon", daysLeft: 0 });
    expect(coverState(period("2026-01-01", "2026-11-15"), today)).toEqual({ state: "ended", daysLeft: -3 });
  });
});

describe("contractState", () => {
  const c = (endsOn: string, flags: { renewed?: boolean; notRenewing?: boolean } = {}) => ({
    startsOn: "2026-01-01",
    endsOn,
    renewed: flags.renewed ?? false,
    notRenewing: flags.notRenewing ?? false,
  });

  it("stops flagging an ending contract once it is renewed or won't be", () => {
    expect(contractState(c("2026-12-01"), today).state).toBe("ends_soon");
    expect(contractState(c("2026-12-01", { renewed: true }), today).state).toBe("renewed");
    expect(contractState(c("2026-11-01", { notRenewing: true }), today).state).toBe("not_renewing");
  });

  it("keeps an active contract active whatever the flags", () => {
    expect(contractState(c("2027-06-01", { notRenewing: true }), today).state).toBe("active");
  });
});

describe("groups and vendors", () => {
  it("puts AMCs together and warranties together", () => {
    expect(contractGroup("camc")).toBe("maintenance");
    expect(contractGroup("extended_warranty")).toBe("warranty");
    expect(needsVendor("amc")).toBe(true);
    expect(needsVendor("warranty")).toBe(false);
  });
});

describe("currentCover", () => {
  const k = (id: string, kind: "amc" | "warranty" | "extended_warranty", startsOn: string, endsOn: string) => ({ id, kind, startsOn, endsOn });

  it("prefers the contract in force, then the next, then the last ended, per group", () => {
    const cover = currentCover(
      [
        k("w-old", "warranty", "2024-03-12", "2026-03-11"),
        k("ext", "extended_warranty", "2026-03-12", "2028-03-11"),
        k("amc-old", "amc", "2025-04-01", "2026-03-31"),
        k("amc-next", "amc", "2027-04-01", "2028-03-31"),
      ],
      today,
    );
    expect(cover.warranty?.id).toBe("ext");
    expect(cover.maintenance?.id).toBe("amc-next");
  });

  it("falls back to the last one that ended", () => {
    const cover = currentCover([k("a", "amc", "2024-04-01", "2025-03-31"), k("b", "amc", "2025-04-01", "2026-03-31")], today);
    expect(cover.maintenance?.id).toBe("b");
    expect(cover.warranty).toBeUndefined();
  });
});

describe("coverDaysText", () => {
  it("says it in plain words", () => {
    expect(coverDaysText("ends_soon", 0)).toBe("Ends today");
    expect(coverDaysText("active", 133)).toBe("Ends in 133 days");
    expect(coverDaysText("ended", -3)).toBe("Ended 3 days ago");
  });
});

describe("reminder days", () => {
  it("defaults to 90, 60, 30, 7 and 0 when unset or broken", () => {
    expect(reminderDays({})).toEqual(DEFAULT_REMINDER_DAYS);
    expect(reminderDays(null)).toEqual(DEFAULT_REMINDER_DAYS);
    expect(reminderDays({ contract_reminder_days: "30" })).toEqual(DEFAULT_REMINDER_DAYS);
    expect(reminderDays({ contract_reminder_days: [-1, 400, "x"] })).toEqual(DEFAULT_REMINDER_DAYS);
  });

  it("reads the saved days, largest first, without repeats", () => {
    expect(reminderDays({ contract_reminder_days: [7, 30, "15", 30, 0] })).toEqual([30, 15, 7, 0]);
  });

  it("checks what an Admin types", () => {
    expect(parseReminderDays("7, 30 30;0")).toEqual({ days: [30, 7, 0] });
    expect(parseReminderDays("  ")).toEqual({ error: "Enter at least one day, for example 30." });
    expect(parseReminderDays("30, two")).toEqual({ error: "Use whole numbers of days, separated by commas." });
    expect(parseReminderDays("-5")).toEqual({ error: "Use whole numbers of days, separated by commas." });
    expect(parseReminderDays("400")).toEqual({ error: "Each reminder is 0 to 365 days before the end." });
    expect(parseReminderDays("1 2 3 4 5 6 7 8 9")).toEqual({ error: "Choose at most 8 reminder days." });
  });

  it("says the days in plain words", () => {
    expect(reminderDaysText([90, 60, 30, 7, 0])).toBe("90, 60, 30 and 7 days before, and on the day it ends");
    expect(reminderDaysText([30])).toBe("30 days before");
    expect(reminderDaysText([1])).toBe("1 day before");
    expect(reminderDaysText([0])).toBe("On the day it ends");
    expect(reminderDaysText([7, 30])).toBe("30 and 7 days before");
    expect(reminderSentLabel(30)).toBe("30 days before the end");
    expect(reminderSentLabel(1)).toBe("1 day before the end");
    expect(reminderSentLabel(0)).toBe("On the end date");
  });
});

describe("expiringSoon", () => {
  const c = (code: string, endsOn: string, extra: { notRenewing?: boolean; renewed?: boolean } = {}) => ({
    code,
    endsOn,
    notRenewing: extra.notRenewing ?? false,
    renewed: extra.renewed ?? false,
  });

  it("lists contracts ending within the window or ended in the last 30 days, soonest first", () => {
    const list = expiringSoon(
      [
        c("far", "2027-06-01"),
        c("in-20", "2026-12-08"),
        c("today", "2026-11-18"),
        c("ended-3", "2026-11-15"),
        c("ended-31", "2026-10-18"),
        c("edge-90", "2027-02-16"),
      ],
      today,
      90,
    );
    expect(list.map((x) => [x.code, x.daysLeft])).toEqual([
      ["ended-3", -3],
      ["today", 0],
      ["in-20", 20],
      ["edge-90", 90],
    ]);
  });

  it("leaves out renewed and not-renewing contracts", () => {
    expect(expiringSoon([c("r", "2026-11-20", { renewed: true }), c("n", "2026-11-20", { notRenewing: true })], today, 90)).toEqual([]);
  });

  it("follows the furthest reminder day", () => {
    expect(expiringSoon([c("in-20", "2026-12-08")], today, 7)).toEqual([]);
  });
});
