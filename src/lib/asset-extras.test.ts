import { describe, expect, it } from "vitest";
import { NO_EXTRAS, readExtras } from "./asset-extras";

const today = "2026-11-21";
const id = "0f8fad5b-d9cb-469f-a165-70867728950e";
const id2 = "7c9e6679-7425-40de-944b-e07fc1f90ae7";

describe("readExtras", () => {
  it("treats nothing sent as nothing to add", () => {
    expect(readExtras("", today)).toEqual({ extras: NO_EXTRAS });
  });

  it("accepts a warranty, an extended warranty, a new AMC, schedules each with its date, and an upload", () => {
    const r = readExtras(
      JSON.stringify({
        warranty: { vendorId: null, contractNo: "", startsOn: "01-11-2026", endsOn: "31-10-2027" },
        extended: { vendorId: null, contractNo: "EXT-1", startsOn: "01-11-2027", endsOn: "31-10-2029" },
        amc: { mode: "new", kind: "amc", vendorId: id, contractNo: "AMC/7", startsOn: "01-11-2027", endsOn: "31-10-2028", cost: "12000", visits: "" },
        schedules: [
          { templateId: id, firstDue: "25-11-2026" },
          { templateId: id2, firstDue: "01-01-2027" },
        ],
        documents: { libraryIds: [id], uploads: [{ path: `${id}/a.pdf`, fileName: "a.pdf", title: "Invoice", docType: "invoice" }] },
      }),
      today,
    );
    expect("extras" in r).toBe(true);
  });

  it("refuses dates that run backwards, a past first due date, and an AMC without a vendor", () => {
    const base = { ...NO_EXTRAS };
    expect(readExtras({ ...base, warranty: { vendorId: null, contractNo: "", startsOn: "01-11-2027", endsOn: "01-11-2026" } }, today)).toEqual({
      error: "The warranty ends before it starts.",
    });
    expect(readExtras({ ...base, schedules: [{ templateId: id, firstDue: "20-11-2026" }] }, today)).toEqual({
      error: "The first job can't be due before today.",
    });
    expect(readExtras({ ...base, schedules: [{ templateId: id, firstDue: "25-11-2029" }] }, today)).toEqual({
      error: "The first job must be due within 2 years.",
    });
    expect(
      "error" in readExtras({ ...base, amc: { mode: "new", kind: "amc", vendorId: "", contractNo: "", startsOn: "01-11-2026", endsOn: "01-11-2027", cost: "", visits: "" } }, today),
    ).toBe(true);
  });

  it("refuses an extended warranty that overlaps the warranty, and a checklist chosen twice", () => {
    const base = { ...NO_EXTRAS };
    expect(
      readExtras(
        {
          ...base,
          warranty: { vendorId: null, contractNo: "", startsOn: "01-11-2026", endsOn: "31-10-2027" },
          extended: { vendorId: null, contractNo: "", startsOn: "31-10-2027", endsOn: "31-10-2028" },
        },
        today,
      ),
    ).toEqual({ error: "The extended warranty must start after the warranty ends." });
    expect(
      readExtras(
        {
          ...base,
          schedules: [
            { templateId: id, firstDue: "25-11-2026" },
            { templateId: id, firstDue: "26-11-2026" },
          ],
        },
        today,
      ),
    ).toEqual({ error: "Each checklist can be chosen once." });
  });

  it("refuses a broken form", () => {
    expect(readExtras("{not json", today)).toEqual({ error: "Something went wrong with the form. Refresh the page and try again." });
  });
});
