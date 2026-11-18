import { addDays, daysBetween } from "@/lib/dates";
import type { Database } from "@/lib/supabase/database.types";

// Reservations (02 "Reservations"; 03 §9). The database numbers them
// (RSV-YYYY-####), refuses clashes, past slots and rooms that can't be
// booked, and books a whole request or nothing. These helpers lay out the
// day grid and expand a request into its dates and slots.

export type ReservationStatus = Database["public"]["Enums"]["reservation_status"];

export const RESERVATION_STATUS_LABEL: Record<ReservationStatus, string> = {
  confirmed: "Confirmed",
  completed: "Completed",
  cancelled: "Cancelled",
};

/** The day grid's hours: 07:00 to 22:00 (slots 7…21). */
export const FIRST_SLOT = 7;
export const LAST_SLOT = 21;
export const GRID_SLOTS: number[] = Array.from({ length: LAST_SLOT - FIRST_SLOT + 1 }, (_, i) => FIRST_SLOT + i);

const hh = (h: number) => `${String(h).padStart(2, "0")}:00`;
/** "09:00–10:00" */
export const slotLabel = (hour: number) => `${hh(hour)}–${hh(hour + 1)}`;
/** "09:00" */
export const slotStart = (hour: number) => hh(hour);

/** A slot that has started (today, at or after its hour) or a past day can't
 *  be booked; the database says the same (IST). */
export function slotStarted(date: string, hour: number, today: string, hourNow: number): boolean {
  const d = daysBetween(today, date);
  return d < 0 || (d === 0 && hour <= hourNow);
}

/** Confirmed bookings show as Completed once their hour is over; the
 *  database marks them so at the end of the day. */
export function shownStatus(
  r: { status: ReservationStatus; bookedOn: string; slotHour: number },
  today: string,
  hourNow: number,
): ReservationStatus {
  if (r.status !== "confirmed") return r.status;
  const d = daysBetween(today, r.bookedOn);
  return d < 0 || (d === 0 && r.slotHour + 1 <= hourNow) ? "completed" : "confirmed";
}

export const MAX_DATES = 62;
export const MAX_ROWS = 300;

/** The dates of a booking: one day, or every chosen weekday (0 = Sunday)
 *  from `from` to `to`. */
export function expandDates(from: string, to: string | null, weekdays: ReadonlySet<number>): string[] | { error: string } {
  if (!to || to === from) return [from];
  const span = daysBetween(from, to);
  if (span < 0) return { error: "The last date is before the first." };
  if (span > 366) return { error: "Book up to a year at a time." };
  const out: string[] = [];
  for (let i = 0; i <= span; i++) {
    const d = addDays(from, i);
    const wd = new Date(`${d}T00:00:00Z`).getUTCDay();
    if (weekdays.size === 0 || weekdays.has(wd)) out.push(d);
  }
  if (out.length === 0) return { error: "None of the chosen weekdays fall in those dates." };
  if (out.length > MAX_DATES) return { error: `That's ${out.length} dates; book up to ${MAX_DATES} at a time.` };
  return out;
}

export const WEEKDAYS = [
  { value: 1, short: "Mon" },
  { value: 2, short: "Tue" },
  { value: 3, short: "Wed" },
  { value: 4, short: "Thu" },
  { value: 5, short: "Fri" },
  { value: 6, short: "Sat" },
  { value: 0, short: "Sun" },
] as const;

/** "09:00–11:00, 14:00–15:00": consecutive slots joined. */
export function slotsText(hours: readonly number[]): string {
  const sorted = [...new Set(hours)].sort((a, b) => a - b);
  const runs: [number, number][] = [];
  for (const h of sorted) {
    const last = runs.at(-1);
    if (last && last[1] === h) last[1] = h + 1;
    else runs.push([h, h + 1]);
  }
  return runs.map(([a, b]) => `${hh(a)}–${hh(b)}`).join(", ");
}
