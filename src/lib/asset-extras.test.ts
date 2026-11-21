import { describe, expect, it } from "vitest";
import { NO_EXTRAS, readExtras } from "./asset-extras";

const today = "2026-11-21";
const id = "0f8fad5b-d9cb-469f-a165-70867728950e";

describe("readExtras", () => {
  it("treats nothing sent as nothing to add", () => {
    expect(readExtras("", today)).toEqual({ extras: NO_EXTRAS });
  });

  it("accepts a warranty, a new AMC, a schedule and an upload", () => {
    const r = readExtras(
      JSON.stringify({
        warranty: { kind: "warranty", vendorId: null, contractNo: "", startsOn: "01-11-2026", endsOn: "31-10-2027" },
        amc: { mode: "new", kind: "amc", vendorId: id, contractNo: "AMC/7", startsOn: "01-11-2027", endsOn: "31-10-2028", cost: "12000", visits: "4" },
        schedules: { templateIds: [id], firstDue: "25-11-2026" },
        documents: { libraryIds: [id], uploads: [{ path: `${id}/a.pdf`, fileName: "a.pdf", title: "Invoice", docType: "invoice" }] },
      }),
      today,
    );
    expect("extras" in r).toBe(true);
  });

  it("refuses dates that run backwards, a past first due date, and an AMC without a vendor", () => {
    const base = { ...NO_EXTRAS };
    expect(readExtras({ ...base, warranty: { kind: "warranty", vendorId: null, contractNo: "", startsOn: "01-11-2027", endsOn: "01-11-2026" } }, today)).toEqual({
      error: "The warranty ends before it starts.",
    });
    expect(readExtras({ ...base, schedules: { templateIds: [id], firstDue: "20-11-2026" } }, today)).toEqual({
      error: "The schedules' first due date can't be in the past.",
    });
    expect(
      "error" in readExtras({ ...base, amc: { mode: "new", kind: "amc", vendorId: "", contractNo: "", startsOn: "01-11-2026", endsOn: "01-11-2027", cost: "", visits: "" } }, today),
    ).toBe(true);
  });

  it("refuses a broken form", () => {
    expect(readExtras("{not json", today)).toEqual({ error: "Something went wrong with the form. Refresh the page and try again." });
  });
});
