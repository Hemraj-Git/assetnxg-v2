import { describe, expect, it } from "vitest";
import { complianceText, inspectionGap, inspectionOutcome, readCheckpoints, type Checkpoint } from "./inspections";

const items: Checkpoint[] = readCheckpoints([
  { key: "pressure", text: "Pressure gauge in green", response: "pass_fail", mandatory: true, photo_required: false },
  { key: "seal", text: "Safety pin and seal intact", response: "pass_fail", mandatory: true, photo_required: true },
  { key: "sign", text: "Sign visible", response: "pass_fail", mandatory: false, photo_required: false },
]);

describe("inspectionGap (mirrors the database)", () => {
  it("asks for required answers, the reason on a fail, and photos", () => {
    expect(inspectionGap(items, {})).toBe("Answer “Pressure gauge in green” first.");
    expect(inspectionGap(items, { pressure: { value: "fail" }, seal: { value: "na" } })).toBe("Say what is wrong for “Pressure gauge in green”.");
    expect(inspectionGap(items, { pressure: { value: "pass" }, seal: { value: "pass" } })).toBe("Add the photo for “Safety pin and seal intact” first.");
  });
  it("lets N/A skip the photo; nothing missing is null", () => {
    expect(inspectionGap(items, { pressure: { value: "pass" }, seal: { value: "na" } })).toBeNull();
    expect(inspectionGap(items, { pressure: { value: "pass" }, seal: { value: "pass", photo: "p.jpg" } })).toBeNull();
  });
});

describe("inspectionOutcome", () => {
  it("fail beats everything; all N/A is Not applicable; else Pass", () => {
    expect(inspectionOutcome(items, { pressure: { value: "pass" }, seal: { value: "fail" } })).toBe("fail");
    expect(inspectionOutcome(items, { pressure: { value: "na" }, seal: { value: "na" } })).toBe("not_applicable");
    expect(inspectionOutcome(items, { pressure: { value: "pass" }, seal: { value: "na" } })).toBe("pass");
  });
});

describe("complianceText", () => {
  it("is passed ÷ completed (03 §8)", () => {
    expect(complianceText(["pass", "pass", "fail", "not_applicable", null])).toBe("50%");
  });
  it("shows — when nothing is completed, never 100%", () => {
    expect(complianceText([null, null])).toBe("—");
    expect(complianceText(["not_applicable"])).toBe("0%");
  });
});
