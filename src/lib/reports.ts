import { addDays, daysBetween } from "@/lib/dates";
import { moduleEnabled, type AppModule, type ModuleRequirement } from "@/lib/modules";

// Reports (02 "Reports": 11, each a filterable table with Export CSV and
// Print / PDF, refresh; filters by dates, location, asset and person;
// Technician workload shows no technician ID). The catalogue, the filters
// and the CSV are here; the rows come from the server, read through RLS.

export type ReportKey =
  | "asset-master"
  | "location-summary"
  | "room-assets"
  | "room-access"
  | "warranty-amc"
  | "preventive"
  | "corrective"
  | "inspections"
  | "service-requests"
  | "technician-workload"
  | "spares"
  | "procurement-departments"
  | "purchase-register"
  | "department-spend"
  | "payments"
  | "vendor-performance";

export type FilterKind = "dates" | "place" | "asset" | "person" | "department" | "type";

export type ReportDef = {
  key: ReportKey;
  title: string;
  description: string;
  group: "Assets and places" | "Maintenance" | "Requests and people" | "Stock" | "Procurement";
  module?: ModuleRequirement;
  filters: FilterKind[];
  /** What the date range applies to. */
  dateLabel?: string;
};

export const REPORTS: ReportDef[] = [
  { key: "asset-master", title: "Asset master", description: "Every asset with its place, category, purchase and status.", group: "Assets and places", filters: ["place", "asset", "person"], },
  { key: "location-summary", title: "Location-wise summary", description: "Rooms and assets per campus and building, by asset status.", group: "Assets and places", filters: ["place"] },
  { key: "room-assets", title: "Room-wise assets", description: "Each room with how many assets it holds, by status.", group: "Assets and places", filters: ["place"] },
  { key: "room-access", title: "Room access & activity", description: "Check-ins and check-outs from the access log.", group: "Assets and places", filters: ["dates", "place", "person"], dateLabel: "Checked in" },
  { key: "warranty-amc", title: "Warranty & AMC", description: "Contracts, their dates, state and the assets they cover.", group: "Assets and places", filters: ["dates"], dateLabel: "Ends" },
  { key: "preventive", title: "Preventive maintenance", description: "Preventive jobs, due dates and whether they were done on time.", group: "Maintenance", module: "maintenance", filters: ["dates", "place", "asset", "person"], dateLabel: "Due" },
  { key: "corrective", title: "Corrective maintenance", description: "Breakdowns, who fixed them, how long it took and vendor cost.", group: "Maintenance", module: "maintenance", filters: ["dates", "place", "asset", "person"], dateLabel: "Raised" },
  { key: "inspections", title: "Inspections", description: "Inspections, inspectors and results, with compliance.", group: "Maintenance", module: "inspections", filters: ["dates", "place", "asset", "person"], dateLabel: "Due" },
  { key: "service-requests", title: "Service requests", description: "Requests, deadlines met or missed, and their jobs.", group: "Requests and people", module: ["maintenance", "housekeeping"], filters: ["dates", "place", "asset"], dateLabel: "Raised" },
  { key: "technician-workload", title: "Technician workload", description: "Open, overdue and completed work per person.", group: "Requests and people", module: ["maintenance", "housekeeping", "inspections"], filters: ["dates", "person"], dateLabel: "Completed" },
  { key: "spares", title: "Inventory spares", description: "Stock on hand, minimum stock, value and where it is kept.", group: "Stock", module: "spares", filters: ["place"] },
  // By department (owner, 28-11-2026): every request belongs to the requester's department.
  { key: "procurement-departments", title: "Procurement by department", description: "Requests raised, completed and rejected, and what was ordered (assets, consumables, services) per department.", group: "Procurement", module: "procurement", filters: ["dates", "department", "type"], dateLabel: "Raised / sent" },
  { key: "purchase-register", title: "Purchase register", description: "Every line sent to a vendor: department, requester, type, category, vendor, quantity and value with GST.", group: "Procurement", module: "procurement", filters: ["dates", "department", "type"], dateLabel: "Sent to the vendor" },
  { key: "department-spend", title: "Department spend by month", description: "Value ordered per department, month by month, split by assets, consumables and services.", group: "Procurement", module: "procurement", filters: ["dates", "department", "type"], dateLabel: "Sent to the vendor" },
  // Payments and vendors (owner, 01-12-2026).
  { key: "payments", title: "Payments", description: "Each part of each purchase order: when it falls due, what was asked for, paid (with TDS) and is outstanding, by vendor and department.", group: "Procurement", module: "procurement", filters: ["dates", "department"], dateLabel: "Sent to the vendor" },
  { key: "vendor-performance", title: "Vendor performance", description: "Each vendor's average rating on the six criteria, orders evaluated and 1s given.", group: "Procurement", module: "procurement", filters: ["dates"], dateLabel: "Evaluated" },
];

export const reportsFor = (modules: readonly AppModule[]) => REPORTS.filter((r) => moduleEnabled(r.module, modules));
/** The reports this person may open: an Admin all of them, the procurement
 *  roles only the procurement ones (owner, 01-12-2026). */
/** The asset and stock reports the inventory keepers also open (owner,
 *  10-12-2026: they see the assets, read only, and keep the inventory). */
export const INVENTORY_REPORTS: readonly string[] = ["asset-master", "location-summary", "room-assets", "spares"];

export const canOpenReport = (r: Pick<ReportDef, "group" | "key">, access: { admin: boolean; reports: boolean; inventory?: boolean }) =>
  access.admin || (access.reports && r.group === "Procurement") || (Boolean(access.inventory) && INVENTORY_REPORTS.includes(r.key));
export const findReport = (key: string) => REPORTS.find((r) => r.key === key) ?? null;

export type ReportFilters = {
  from: string;
  to: string;
  /** "campus:<id>" | "building:<id>" | "room:<id>" | "" */
  place: string;
  /** Text matched against asset ID and name. */
  asset: string;
  person: string;
  /** A department's id, or "". */
  department: string;
  /** What was bought: an asset, a consumable or a service, or "". */
  type: "" | "asset" | "consumable" | "service";
};

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const validIso = (v: unknown): v is string => typeof v === "string" && ISO.test(v) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;

/** Filters from the address. Dates default to the last 30 days; a range is
 *  at most 3 years and never backwards. */
export function parseFilters(q: Record<string, string | string[] | undefined>, today: string): ReportFilters {
  let to = validIso(q.to) ? q.to : today;
  let from = validIso(q.from) ? q.from : addDays(to, -29);
  if (daysBetween(from, to) < 0) [from, to] = [to, from];
  if (daysBetween(from, to) > 366 * 3) from = addDays(to, -366 * 3);
  const place = typeof q.place === "string" && /^(campus|building|room):/.test(q.place) && UUID.test(q.place.split(":")[1] ?? "") ? q.place : "";
  const asset = typeof q.asset === "string" ? q.asset.trim().slice(0, 80) : "";
  const person = typeof q.person === "string" && UUID.test(q.person) ? q.person : "";
  const department = typeof q.department === "string" && UUID.test(q.department) ? q.department : "";
  const type = q.type === "asset" || q.type === "consumable" || q.type === "service" ? q.type : "";
  return { from, to, place, asset, person, department, type };
}

export function filterQuery(f: ReportFilters, def: ReportDef): string {
  const p = new URLSearchParams();
  if (def.filters.includes("dates")) {
    p.set("from", f.from);
    p.set("to", f.to);
  }
  if (def.filters.includes("place") && f.place) p.set("place", f.place);
  if (def.filters.includes("asset") && f.asset) p.set("asset", f.asset);
  if (def.filters.includes("person") && f.person) p.set("person", f.person);
  if (def.filters.includes("department") && f.department) p.set("department", f.department);
  if (def.filters.includes("type") && f.type) p.set("type", f.type);
  return p.toString();
}

export type ColumnKind = "text" | "id" | "date" | "datetime" | "number" | "money" | "percent";
export type ReportColumn = { key: string; label: string; kind: ColumnKind };
export type ReportValue = string | number | null;
export type ReportRow = Record<string, ReportValue>;
export type ReportResult = { columns: ReportColumn[]; rows: ReportRow[]; totals?: ReportRow; note?: string };

/** One CSV cell: quoted when needed; formula-looking text is defused so a
 *  spreadsheet never runs it. */
export function csvCell(v: ReportValue): string {
  if (v === null || v === undefined) return "";
  let s = String(v);
  if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** CSV with a header row; dates stay ISO (CLAUDE.md: ISO in exports). A
 *  byte-order mark lets Excel read ₹ and other characters. */
export function toCsv(result: ReportResult): string {
  const lines = [result.columns.map((c) => csvCell(c.label)).join(",")];
  for (const row of result.rows) lines.push(result.columns.map((c) => csvCell(row[c.key] ?? null)).join(","));
  if (result.totals) lines.push(result.columns.map((c) => csvCell(result.totals![c.key] ?? null)).join(","));
  return `﻿${lines.join("\r\n")}\r\n`;
}
