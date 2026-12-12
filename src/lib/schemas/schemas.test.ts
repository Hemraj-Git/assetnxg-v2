import { describe, expect, it } from "vitest";
import { displayDate, endsBefore, maxText, optionalDisplayDate, optionalWholeNumber, requiredText } from "./common";
import { quotationFields } from "./quotation";

const ok = (s: { safeParse: (v: unknown) => { success: boolean } }, v: unknown) => s.safeParse(v).success;
const msg = (s: { safeParse: (v: unknown) => { success: boolean; error?: { issues: { message: string }[] } } }, v: unknown) => s.safeParse(v).error?.issues[0]?.message;

describe("common pieces", () => {
  it("dates: DD-MM-YYYY, empty allowed only when optional", () => {
    expect(ok(optionalDisplayDate(), "")).toBe(true);
    expect(ok(optionalDisplayDate(), "05-12-2026")).toBe(true);
    expect(msg(optionalDisplayDate(), "2026-12-05")).toBe("Enter the date as DD-MM-YYYY.");
    expect(msg(optionalDisplayDate(), "31-02-2026")).toBe("Enter the date as DD-MM-YYYY.");
    expect(msg(displayDate(), "")).toBe("Enter the date.");
    expect(ok(displayDate(), "1-1-2026")).toBe(true);
  });

  it("text limits count trimmed characters", () => {
    expect(ok(maxText(5), "  abc  ")).toBe(true);
    expect(ok(maxText(5), "abcdef")).toBe(false);
    expect(msg(requiredText("Enter a name."), "   ")).toBe("Enter a name.");
  });

  it("whole numbers within a limit, empty allowed", () => {
    const n = optionalWholeNumber(3650, "Enter a number of days.");
    expect(ok(n, "")).toBe(true);
    expect(ok(n, "30")).toBe(true);
    expect(ok(n, "3651")).toBe(false);
    expect(ok(n, "3.5")).toBe(false);
  });

  it("endsBefore compares only when both dates are given", () => {
    expect(endsBefore("10-12-2026", "09-12-2026")).toBe(true);
    expect(endsBefore("10-12-2026", "10-12-2026")).toBe(false);
    expect(endsBefore("", "09-12-2026")).toBe(false);
  });
});

describe("quotation rules (wizard and saveQuotation)", () => {
  const good = {
    vendorId: "6f9b2c1e-1111-4a4a-9a9a-123456789abc",
    vendorRef: "",
    quotedOn: "01-12-2026",
    validUntil: "31-12-2026",
    deliveryDays: "7",
    terms: "",
    notes: "",
    matchesSpec: true,
    lines: [{ requisitionItemId: "i1", unitPrice: "1,250.50", taxPercent: "18" }],
  };

  it("accepts a complete quotation", () => {
    expect(ok(quotationFields, good)).toBe(true);
  });

  it("needs a vendor", () => {
    expect(msg(quotationFields, { ...good, vendorId: "" })).toBe("Choose the vendor.");
  });

  it("won't let validity end before the quotation date, on validUntil", () => {
    const r = quotationFields.safeParse({ ...good, validUntil: "30-11-2026" });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]).toMatchObject({ path: ["validUntil"], message: "It can't end before the quotation date." });
  });

  it("puts a line's problem on its own field", () => {
    const noPrice = quotationFields.safeParse({ ...good, lines: [{ requisitionItemId: "i1", unitPrice: "", taxPercent: "" }] });
    expect(noPrice.error?.issues[0]).toMatchObject({ path: ["lines", 0, "unitPrice"], message: "Enter the price per unit." });
    const badTax = quotationFields.safeParse({ ...good, lines: [{ requisitionItemId: "i1", unitPrice: "10", taxPercent: "150" }] });
    expect(badTax.error?.issues[0]).toMatchObject({ path: ["lines", 0, "taxPercent"] });
  });

  it("delivery days are a whole number up to 3650", () => {
    expect(msg(quotationFields, { ...good, deliveryDays: "abc" })).toBe("Enter a number of days.");
  });
});
