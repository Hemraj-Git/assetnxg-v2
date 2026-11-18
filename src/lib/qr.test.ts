import { describe, expect, it } from "vitest";
import { MAX_PRINT, cellOrigin, parseCodes, perSheet, qrPath, qrRuns, qrUrl, toSheets } from "./qr";

describe("qrUrl", () => {
  it("joins the client's address and the key", () => {
    expect(qrUrl("https://soms.assetnxg.app/", "abc")).toBe("https://soms.assetnxg.app/qr/abc");
  });
});

describe("qrRuns / qrPath", () => {
  const url = qrUrl("https://soms.assetnxg.app", "0123456789abcdef0123456789abcdef");
  const qr = qrRuns(url);

  it("makes a version 4 code for a label link (33 × 33)", () => {
    expect(qr.size).toBe(33);
  });
  it("has the three finder squares (top-left row is 7 dark)", () => {
    expect(qr.runs.find(([r, c]) => r === 0 && c === 0)?.[2]).toBe(7);
  });
  it("is the same every time for the same link", () => {
    expect(qrPath(qrRuns(url))).toBe(qrPath(qr));
  });
  it("shifts by the quiet zone", () => {
    expect(qrPath(qr, 2).startsWith("M2 2h7v1h-7z")).toBe(true);
  });
});

describe("sheets", () => {
  it("fits 4 placards and 20 labels per A4", () => {
    expect(perSheet("room")).toBe(4);
    expect(perSheet("asset")).toBe(20);
  });
  it("splits into sheets", () => {
    expect(toSheets(Array.from({ length: 21 }, (_, i) => i), "asset").map((s) => s.length)).toEqual([20, 1]);
    expect(toSheets([], "room")).toEqual([]);
  });
  it("places labels on the A4 grid, inside the page", () => {
    expect(cellOrigin("asset", 0)).toEqual({ x: 5, y: 23.5 });
    expect(cellOrigin("asset", 19)).toEqual({ x: 155, y: 223.5 });
    expect(cellOrigin("asset", 19).x + 50).toBeLessThanOrEqual(210);
    expect(cellOrigin("asset", 19).y + 50).toBeLessThanOrEqual(297);
    expect(cellOrigin("room", 3)).toEqual({ x: 105, y: 148.5 });
  });
});

describe("parseCodes", () => {
  it("cleans, de-duplicates and caps", () => {
    expect(parseCodes(" rom-0001,ROM-0001,AST-0002,bad,../x")).toEqual(["ROM-0001", "AST-0002"]);
    expect(parseCodes(undefined)).toEqual([]);
    const many = Array.from({ length: 500 }, (_, i) => `AST-${String(i + 1).padStart(4, "0")}`).join(",");
    expect(parseCodes(many)).toHaveLength(MAX_PRINT);
  });
});
