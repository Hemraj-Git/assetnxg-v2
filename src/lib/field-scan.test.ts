import { describe, expect, it } from "vitest";
import { checkInPurpose, parseScan, scanHref } from "./field-scan";

const origin = "https://smi.assetnxg.app";
const key = "a1b2c3d4e5f60718293a4b5c6d7e8f90";

describe("parseScan", () => {
  it("reads v2 labels and v1 links; anything else isn't ours", () => {
    expect(parseScan(`https://smi.assetnxg.app/qr/${key}`, origin)).toEqual({ kind: null, ref: key });
    expect(parseScan(`/qr/${key}/`, origin)).toEqual({ kind: null, ref: key });
    expect(parseScan("https://soms.assetnxg.app/mobile?type=room&id=ROM-0012", origin)).toEqual({ kind: "room", ref: "ROM-0012" });
    expect(parseScan("https://x.test/qr?type=asset&code=AST-0001", origin)).toEqual({ kind: "asset", ref: "AST-0001" });
    expect(parseScan("hello", origin)).toBeNull();
    expect(parseScan("https://evil.test/?type=room&id=../../x", origin)).toBeNull();
    expect(parseScan("https://x.test/qr/short", origin)).toBeNull();
  });
  it("opens the right field screen", () => {
    expect(scanHref({ kind: "room", ref: "ROM-0012" })).toBe("/mobile/rooms/ROM-0012");
    expect(scanHref({ kind: null, ref: key })).toBe(`/mobile/qr/${key}`);
  });
});

describe("checkInPurpose", () => {
  it("joins the choice and details; Other needs details", () => {
    expect(checkInPurpose("", "")).toEqual({ problem: "Choose why you are here." });
    expect(checkInPurpose("Other", " ")).toEqual({ problem: "Say what the visit is for." });
    expect(checkInPurpose("Other", "Audit")).toEqual({ purpose: "Audit" });
    expect(checkInPurpose("Lab session", "2nd year")).toEqual({ purpose: "Lab session: 2nd year" });
    expect(checkInPurpose("Meeting", "")).toEqual({ purpose: "Meeting" });
  });
});
