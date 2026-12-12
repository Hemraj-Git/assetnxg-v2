import { describe, expect, it } from "vitest";
import { currencySymbol, formatAmount, formatMoney, moneyFormatter } from "./money";

describe("formatAmount", () => {
  it("groups the Indian way with two decimals by default", () => {
    expect(formatAmount(48500)).toBe("48,500.00");
    expect(formatAmount(1240000)).toBe("12,40,000.00");
    expect(formatAmount(18500000.5)).toBe("1,85,00,000.50");
  });

  it("follows the client's locale", () => {
    expect(formatAmount(1240000, "en-GB")).toBe("1,240,000.00");
    expect(formatAmount(1240000, "en-US")).toBe("1,240,000.00");
    expect(formatAmount(1240000, "en-IN")).toBe("12,40,000.00");
  });

  it("falls back to en-IN for a locale it doesn't know", () => {
    expect(formatAmount(1240000, "not a locale")).toBe("12,40,000.00");
  });

  it("is empty for missing values", () => {
    expect(formatAmount(null)).toBe("");
    expect(formatAmount(Number.NaN)).toBe("");
    expect(formatAmount(undefined, "en-GB")).toBe("");
  });
});

describe("currencySymbol", () => {
  it("knows the usual symbols", () => {
    expect(currencySymbol()).toBe("₹");
    expect(currencySymbol("INR", "en-GB")).toBe("₹");
    expect(currencySymbol("NGN", "en-GB")).toBe("₦");
    expect(currencySymbol("GBP", "en-GB")).toBe("£");
    expect(currencySymbol("EUR", "en-GB")).toBe("€");
    expect(currencySymbol("USD", "en-US")).toBe("$");
  });

  it("uses the code where the symbol is the code or shared", () => {
    expect(currencySymbol("AED", "en-GB")).toBe("AED");
    expect(currencySymbol("sgd")).toBe("SGD");
    expect(currencySymbol("LKR", "en-IN")).toBe("LKR");
  });

  it("shows an unknown code as it is", () => {
    expect(currencySymbol("XYZ1")).toBe("XYZ1");
  });
});

describe("formatMoney and moneyFormatter", () => {
  it("puts the symbol before the amount", () => {
    expect(formatMoney(1240000)).toBe("₹ 12,40,000.00");
    expect(formatMoney(1240000, { currency: "NGN", locale: "en-GB" })).toBe("₦ 1,240,000.00");
    expect(formatMoney(null)).toBe("");
  });

  it("bundles a client's settings", () => {
    const f = moneyFormatter({ currency: "GBP", locale: "en-GB" });
    expect(f.symbol).toBe("£");
    expect(f.amount(2500.5)).toBe("2,500.50");
    expect(f.money(2500.5)).toBe("£ 2,500.50");
    expect(f.money(null)).toBe("");
  });
});
