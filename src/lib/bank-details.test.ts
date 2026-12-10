import { describe, expect, it } from "vitest";
import { bankFromRow, bankText, readBank, type BankDetails } from "./bank-details";

const blank: Record<keyof BankDetails, string> = { accountName: "", bankName: "", branch: "", accountNumber: "", ifsc: "", accountType: "", upiId: "", note: "" };

describe("readBank", () => {
  it("empty everywhere is no bank details", () => {
    expect(readBank(blank)).toEqual({ value: null });
  });
  it("tidies and accepts a full account", () => {
    const r = readBank({ ...blank, accountName: " Cool Air Pvt Ltd ", bankName: "SBI", branch: "MG Road", accountNumber: "1234 5678 9012", ifsc: "sbin0001234", accountType: "current" });
    expect(r).toEqual({
      value: { accountName: "Cool Air Pvt Ltd", bankName: "SBI", branch: "MG Road", accountNumber: "123456789012", ifsc: "SBIN0001234", accountType: "current", upiId: null, note: null },
    });
  });
  it("needs the name, number and IFSC once any account field is given", () => {
    expect(readBank({ ...blank, bankName: "SBI" })).toEqual({ field: "accountName", error: "Enter the name the account is in." });
    expect(readBank({ ...blank, accountName: "A", ifsc: "SBIN0001234" })).toEqual({ field: "accountNumber", error: "Enter the account number." });
    expect(readBank({ ...blank, accountName: "A", accountNumber: "123456789" })).toEqual({ field: "ifsc", error: "Enter the IFSC." });
  });
  it("checks the IFSC, account number and UPI ID", () => {
    expect(readBank({ ...blank, accountName: "A", accountNumber: "123456789", ifsc: "SBIN1001234" })).toMatchObject({ field: "ifsc" });
    expect(readBank({ ...blank, accountName: "A", accountNumber: "12AB", ifsc: "SBIN0001234" })).toMatchObject({ field: "accountNumber" });
    expect(readBank({ ...blank, upiId: "coolair" })).toMatchObject({ field: "upiId" });
    expect(readBank({ ...blank, upiId: "coolair@okhdfc" })).toMatchObject({ value: { upiId: "coolair@okhdfc" } });
  });
  it("keeps an earlier note on its own", () => {
    expect(readBank({ ...blank, note: "Old text" })).toMatchObject({ value: { note: "Old text", accountNumber: null } });
  });
});

describe("bankText", () => {
  it("lists what is there", () => {
    expect(
      bankText({ accountName: "Cool Air", bankName: "SBI", branch: "MG Road", accountNumber: "123456789", ifsc: "SBIN0001234", accountType: "savings", upiId: null, note: null }),
    ).toBe("Account name: Cool Air\nBank: SBI, MG Road\nAccount no.: 123456789 (Savings)\nIFSC: SBIN0001234");
  });
  it("shows an earlier note alone as it was", () => {
    expect(bankText({ accountName: null, bankName: null, branch: null, accountNumber: null, ifsc: null, accountType: null, upiId: null, note: "Test Bank, A/c 0001" })).toBe("Test Bank, A/c 0001");
    expect(bankText(null)).toBeNull();
  });
});

describe("bankFromRow", () => {
  it("maps the columns and drops an unknown account type", () => {
    expect(bankFromRow({ account_name: "A", bank_name: null, branch: null, account_number: "1", ifsc: null, account_type: "nri", upi_id: null, details: null })?.accountType).toBeNull();
    expect(bankFromRow(null)).toBeNull();
  });
});
