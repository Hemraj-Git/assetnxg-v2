import { daysBetween } from "@/lib/dates";
import { RESERVATION_STATUS_LABEL, shownStatus, slotLabel } from "@/lib/reservations";
import type { TableDefaults } from "@/lib/table-params";
import type { ReservationRow } from "./data";

// The bookings list: views, search and sort. The day grid is the default
// page; the list covers 90 days back and everything ahead.

export const RESERVATIONS_TABLE: TableDefaults = {
  sortable: ["code", "room", "when", "purpose", "status"],
  sort: "when",
  dir: "asc",
};

export type ListView = "upcoming" | "past" | "cancelled" | "all";
export const LIST_VIEWS: ListView[] = ["upcoming", "past", "cancelled", "all"];
export const LIST_VIEW_LABEL: Record<ListView, string> = { upcoming: "Coming up", past: "Past", cancelled: "Cancelled", all: "All" };

export function parseListView(v: unknown): ListView {
  return typeof v === "string" && (LIST_VIEWS as string[]).includes(v) ? (v as ListView) : "upcoming";
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;
/** ?date=YYYY-MM-DD, within two years of today; otherwise today. */
export function parseDay(v: unknown, today: string): string {
  if (typeof v !== "string" || !ISO.test(v)) return today;
  const d = new Date(`${v}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v) return today;
  return Math.abs(daysBetween(today, v)) <= 730 ? v : today;
}

export function inListView(r: ReservationRow, view: ListView, today: string, hourNow: number): boolean {
  const s = shownStatus(r, today, hourNow);
  switch (view) {
    case "upcoming":
      return s === "confirmed";
    case "past":
      return s === "completed";
    case "cancelled":
      return s === "cancelled";
    default:
      return true;
  }
}

export function listViewCounts(rows: readonly ReservationRow[], today: string, hourNow: number): Record<ListView, number> {
  const out = { upcoming: 0, past: 0, cancelled: 0, all: rows.length };
  for (const r of rows) for (const v of ["upcoming", "past", "cancelled"] as const) if (inListView(r, v, today, hourNow)) out[v] += 1;
  return out;
}

export function reservationSearchText(r: ReservationRow): string {
  return [r.code, r.roomName, r.roomCode, r.place, r.purpose, r.bookedFor ?? "", r.departmentName ?? "", r.bookedByName ?? "", slotLabel(r.slotHour), RESERVATION_STATUS_LABEL[r.status]].join(" ");
}

export function reservationSortValue(r: ReservationRow, column: string): string | number | null {
  switch (column) {
    case "code":
      return r.code;
    case "room":
      return `${r.roomName} ${r.bookedOn} ${String(r.slotHour).padStart(2, "0")}`;
    case "when":
      return `${r.bookedOn} ${String(r.slotHour).padStart(2, "0")}`;
    case "purpose":
      return r.purpose;
    case "status":
      return r.status;
    default:
      return null;
  }
}
