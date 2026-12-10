import { describe, expect, it } from "vitest";
import { isNewVersion, isOldVersionError } from "./app-version";

describe("isNewVersion", () => {
  it("is new only when both are known and differ", () => {
    expect(isNewVersion("dpl_a", "dpl_b")).toBe(true);
    expect(isNewVersion("dpl_a", "dpl_a")).toBe(false);
  });
  it("is never new when either side is unknown", () => {
    expect(isNewVersion(null, "dpl_b")).toBe(false);
    expect(isNewVersion("dpl_a", null)).toBe(false);
    expect(isNewVersion(undefined, undefined)).toBe(false);
    expect(isNewVersion("", "dpl_b")).toBe(false);
  });
});

describe("isOldVersionError", () => {
  it("spots a missing server action", () => {
    expect(isOldVersionError(new Error('Server Action "7f3a…" was not found on the server.'))).toBe(true);
    expect(isOldVersionError(new Error("Failed to find Server Action \"abc\". This request might be from an older or newer deployment."))).toBe(true);
  });
  it("spots a missing code file", () => {
    const chunk = Object.assign(new Error("Loading chunk 123 failed."), { name: "ChunkLoadError" });
    expect(isOldVersionError(chunk)).toBe(true);
    expect(isOldVersionError(new TypeError("Failed to fetch dynamically imported module: https://x/_next/static/chunks/a.js"))).toBe(true);
  });
  it("leaves other errors alone", () => {
    expect(isOldVersionError(new Error("fetch failed"))).toBe(false);
    expect(isOldVersionError(new Error("Something went wrong"))).toBe(false);
    expect(isOldVersionError(null)).toBe(false);
    expect(isOldVersionError({ digest: "123" })).toBe(false);
  });
});
