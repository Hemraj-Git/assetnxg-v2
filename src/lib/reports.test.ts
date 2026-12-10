import { describe, expect, it } from "vitest";
import { REPORTS, canOpenReport, csvCell, filterQuery, findReport, parseFilters, reportsFor, toCsv } from "./reports";

const today = "2026-11-19";
const uuid = "0f8fad5b-d9cb-469f-a165-70867728950e";

describe("catalogue", () => {
  it("has the 11 reports of v1, 3 by department and 2 for payments and vendors, with unique keys", () => {
    expect(REPORTS).toHaveLength(16);
    expect(new Set(REPORTS.map((r) => r.key)).size).toBe(16);
    expect(reportsFor(["procurement"]).map((r) => r.key)).toEqual(expect.arrayContaining(["procurement-departments", "purchase-register", "department-spend"]));
  });
  it("shows only the reports whose module is on", () => {
    const core = reportsFor([]).map((r) => r.key);
    expect(core).toEqual(["asset-master", "location-summary", "room-assets", "room-access", "warranty-amc"]);
    expect(reportsFor(["inspections"]).map((r) => r.key)).toContain("technician-workload");
    expect(findReport("spares")?.module).toBe("spares");
    expect(findReport("nope")).toBeNull();
  });
});

describe("who opens which report", () => {
  it("Admins open all; the procurement roles only the procurement ones", () => {
    const pm = { admin: false, reports: true };
    expect(REPORTS.filter((r) => canOpenReport(r, pm)).map((r) => r.key)).toEqual(["procurement-departments", "purchase-register", "department-spend", "payments", "vendor-performance"]);
    expect(REPORTS.every((r) => canOpenReport(r, { admin: true, reports: true }))).toBe(true);
    expect(REPORTS.some((r) => canOpenReport(r, { admin: false, reports: false }))).toBe(false);
  });
  it("the inventory keepers also open the asset and stock reports (10-12-2026)", () => {
    const keeper = { admin: false, reports: false, inventory: true };
    expect(REPORTS.filter((r) => canOpenReport(r, keeper)).map((r) => r.key)).toEqual(["asset-master", "location-summary", "room-assets", "spares"]);
  });
  it("keeps a department and a type only on the reports that use them", () => {
    const f = parseFilters({ department: uuid, type: "service" }, today);
    expect(filterQuery(f, findReport("purchase-register")!)).toBe(`from=2026-10-21&to=2026-11-19&department=${uuid}&type=service`);
    expect(filterQuery(f, findReport("location-summary")!)).toBe("");
    expect(parseFilters({ department: "x", type: "boat" }, today)).toMatchObject({ department: "", type: "" });
  });
});

describe("parseFilters", () => {
  it("defaults to the last 30 days", () => {
    expect(parseFilters({}, today)).toEqual({ from: "2026-10-21", to: today, place: "", asset: "", person: "", department: "", type: "" });
  });
  it("swaps a backwards range, caps it at 3 years, rejects bad values", () => {
    expect(parseFilters({ from: "2026-11-30", to: "2026-11-01" }, today)).toMatchObject({ from: "2026-11-01", to: "2026-11-30" });
    expect(parseFilters({ from: "2000-01-01", to: today }, today).from).toBe("2023-11-17");
    expect(parseFilters({ from: "2026-02-30", place: "room:x", person: "bob" }, today)).toMatchObject({ from: "2026-10-21", place: "", person: "" });
    expect(parseFilters({ place: `building:${uuid}`, person: uuid, asset: "  AST-0001 " }, today)).toMatchObject({
      place: `building:${uuid}`,
      person: uuid,
      asset: "AST-0001",
    });
  });
  it("keeps only the filters a report uses in its address", () => {
    const f = parseFilters({ place: `room:${uuid}`, person: uuid }, today);
    expect(filterQuery(f, findReport("location-summary")!)).toBe(`place=room%3A${uuid}`);
    expect(filterQuery(f, findReport("technician-workload")!)).toBe(`from=2026-10-21&to=2026-11-19&person=${uuid}`);
  });
});

describe("CSV", () => {
  it("quotes, escapes and defuses formulas", () => {
    expect(csvCell(null)).toBe("");
    expect(csvCell(12.5)).toBe("12.5");
    expect(csvCell('Say "hi", then')).toBe('"Say ""hi"", then"');
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell(-5)).toBe("-5");
  });
  it("writes a header, rows and totals, with a BOM for Excel", () => {
    const csv = toCsv({
      columns: [
        { key: "code", label: "Asset ID", kind: "id" },
        { key: "on", label: "Bought", kind: "date" },
      ],
      rows: [{ code: "AST-0001", on: "2026-11-01" }],
      totals: { code: "Total", on: null },
    });
    expect(csv).toBe("﻿Asset ID,Bought\r\nAST-0001,2026-11-01\r\nTotal,\r\n");
  });
});
