import { describe, expect, it } from "vitest";
import { currencyOptions, localeOptions, timeZoneOptions, utcOffset, withCurrent } from "./options";

describe("console choices", () => {
  it("lists every time zone, with its offset and, for common ones, the country", () => {
    const zones = timeZoneOptions();
    expect(zones.length).toBeGreaterThan(300);
    expect(zones.find((z) => z.value === "Africa/Lagos")).toEqual({ value: "Africa/Lagos", label: "Africa/Lagos · UTC+01:00", hint: "Nigeria" });
    expect(zones.find((z) => z.value === "Asia/Kolkata")?.label).toBe("Asia/Kolkata · UTC+05:30");
    expect(zones.some((z) => z.value === "UTC")).toBe(true);
  });

  it("writes offsets the UTC way, including quarter hours and summer time", () => {
    expect(utcOffset("Asia/Kathmandu")).toBe("UTC+05:45");
    expect(utcOffset("Europe/London", new Date("2027-07-01T12:00:00Z"))).toBe("UTC+01:00");
    expect(utcOffset("Europe/London", new Date("2027-01-01T12:00:00Z"))).toBe("UTC+00:00");
    expect(utcOffset("America/New_York", new Date("2027-01-01T12:00:00Z"))).toBe("UTC−05:00");
  });

  it("lists every currency with its symbol and name", () => {
    const list = currencyOptions();
    expect(list.length).toBeGreaterThan(100);
    expect(list.find((c) => c.value === "NGN")?.label).toBe("₦ Nigerian Naira (NGN)");
    expect(list.find((c) => c.value === "INR")?.label).toBe("₹ Indian Rupee (INR)");
    expect(list.find((c) => c.value === "AED")?.label).toBe("United Arab Emirates Dirham (AED)");
  });

  it("offers English number formats with a decimal point", () => {
    const list = localeOptions();
    expect(list.find((l) => l.value === "en-IN")?.label).toBe("English (India) · 12,40,000.00");
    expect(list.find((l) => l.value === "en-NG")?.label).toBe("English (Nigeria) · 1,240,000.00");
    expect(list.every((l) => /^en-[A-Z]{2}$/.test(l.value))).toBe(true);
  });

  it("keeps a value set earlier selectable", () => {
    expect(withCurrent([{ value: "a", label: "A" }], "b")[0]).toEqual({ value: "b", label: "b" });
    expect(withCurrent([{ value: "a", label: "A" }], "a")).toHaveLength(1);
  });
});
