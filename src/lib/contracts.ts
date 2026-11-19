import { daysBetween } from "@/lib/dates";
import type { Database } from "@/lib/supabase/database.types";

// Warranty and AMC contracts that cover assets (owner, 18-11-2026; 06 §A).
// Dates are ISO calendar dates; "today" is the client's today (pass
// todayIso(timeZone)). The database checks the rules; these explain them.

export type ContractKind = Database["public"]["Enums"]["contract_kind"];

export const CONTRACT_KINDS: readonly ContractKind[] = ["amc", "camc", "warranty", "extended_warranty"];

export const KIND_LABEL: Record<ContractKind, string> = {
  amc: "AMC",
  camc: "Comprehensive AMC",
  warranty: "Warranty",
  extended_warranty: "Extended warranty",
};

/** Overlaps are checked within a group: an asset can have a warranty and an
 *  AMC at once, but not two AMCs. */
export type ContractGroup = "maintenance" | "warranty";

export function contractGroup(kind: ContractKind): ContractGroup {
  return kind === "amc" || kind === "camc" ? "maintenance" : "warranty";
}

/** An AMC needs a vendor; a warranty may be from the maker. */
export function needsVendor(kind: ContractKind): boolean {
  return contractGroup(kind) === "maintenance";
}

export type CoverState = "upcoming" | "active" | "ends_soon" | "ended";

/** Days before the end when a contract shows as "Ends soon". The Warranty &
 *  AMC module makes its reminder days a setting; this is the list's cue. */
export const ENDS_SOON_DAYS = 30;

export function coverState(
  period: { startsOn: string | null; endsOn: string | null },
  today: string,
): { state: CoverState; daysLeft: number | null } {
  if (period.startsOn && daysBetween(today, period.startsOn) > 0) {
    return { state: "upcoming", daysLeft: period.endsOn ? daysBetween(today, period.endsOn) : null };
  }
  if (!period.endsOn) return { state: "active", daysLeft: null };
  const daysLeft = daysBetween(today, period.endsOn);
  if (daysLeft < 0) return { state: "ended", daysLeft };
  if (daysLeft <= ENDS_SOON_DAYS) return { state: "ends_soon", daysLeft };
  return { state: "active", daysLeft };
}

export const COVER_LABEL: Record<CoverState, string> = {
  upcoming: "Starts later",
  active: "Active",
  ends_soon: "Ends soon",
  ended: "Ended",
};

/** "Ends in 12 days", "Ends today", "Ended 3 days ago". */
export function coverDaysText(state: CoverState, daysLeft: number | null): string {
  if (daysLeft === null) return "";
  if (state === "ended") return daysLeft === -1 ? "Ended yesterday" : `Ended ${-daysLeft} days ago`;
  if (daysLeft === 0) return "Ends today";
  return daysLeft === 1 ? "Ends tomorrow" : `Ends in ${daysLeft} days`;
}

export type ContractState = CoverState | "renewed" | "not_renewing";

export const CONTRACT_STATE_LABEL: Record<ContractState, string> = {
  ...COVER_LABEL,
  renewed: "Renewed",
  not_renewing: "Not renewing",
};

/**
 * A contract's state for lists: ending or ended contracts that were renewed,
 * or that won't be renewed, stop showing as needing attention.
 */
export function contractState(
  c: { startsOn: string; endsOn: string; notRenewing: boolean; renewed: boolean },
  today: string,
): { state: ContractState; daysLeft: number | null } {
  const base = coverState(c, today);
  const winding = base.state === "ends_soon" || base.state === "ended";
  if (winding && c.renewed) return { state: "renewed", daysLeft: base.daysLeft };
  if (winding && c.notRenewing) return { state: "not_renewing", daysLeft: base.daysLeft };
  return base;
}

/** True when the list should flag it: ending soon or ended, not handled. */
export function needsAttention(state: ContractState): boolean {
  return state === "ends_soon" || state === "ended";
}

// ── Reminders (Warranty & AMC module) ───────────────────────────────────
// Days before a contract ends when Admins and the covered assets' people are
// told (08:00 in the client's time zone). Kept in organizations.settings as
// contract_reminder_days; the database reads it the same way.

export const DEFAULT_REMINDER_DAYS: readonly number[] = [90, 60, 30, 7, 0];
export const MAX_REMINDER_DAYS = 8;

const cleanDays = (days: readonly number[]) => [...new Set(days)].sort((a, b) => b - a);

/** The client's reminder days, largest first (the default when unset or broken). */
export function reminderDays(settings: unknown): number[] {
  const raw = settings && typeof settings === "object" ? (settings as Record<string, unknown>).contract_reminder_days : undefined;
  if (!Array.isArray(raw)) return [...DEFAULT_REMINDER_DAYS];
  const days = raw
    .map((d) => (typeof d === "number" ? d : typeof d === "string" && /^\d{1,3}$/.test(d) ? Number(d) : NaN))
    .filter((d) => Number.isInteger(d) && d >= 0 && d <= 365);
  return days.length ? cleanDays(days) : [...DEFAULT_REMINDER_DAYS];
}

/** What an Admin typed ("90, 60, 30, 7, 0") as days, or why not. */
export function parseReminderDays(input: string): { days: number[] } | { error: string } {
  const parts = input.split(/[\s,;]+/).filter(Boolean);
  if (parts.length === 0) return { error: "Enter at least one day, for example 30." };
  if (parts.some((p) => !/^\d{1,3}$/.test(p))) return { error: "Use whole numbers of days, separated by commas." };
  const days = cleanDays(parts.map(Number));
  if (days.some((d) => d > 365)) return { error: "Each reminder is 0 to 365 days before the end." };
  if (days.length > MAX_REMINDER_DAYS) return { error: `Choose at most ${MAX_REMINDER_DAYS} reminder days.` };
  return { days };
}

/** "90, 60, 30 and 7 days before, and on the day it ends". */
export function reminderDaysText(days: readonly number[]): string {
  const before = cleanDays(days).filter((d) => d > 0);
  const onTheDay = days.includes(0);
  const list =
    before.length === 0
      ? ""
      : before.length === 1
        ? `${before[0]} ${before[0] === 1 ? "day" : "days"} before`
        : `${before.slice(0, -1).join(", ")} and ${before[before.length - 1]} days before`;
  if (!list) return onTheDay ? "On the day it ends" : "";
  return onTheDay ? `${list}, and on the day it ends` : list;
}

/** "30 days before the end" / "On the end date" for a sent reminder. */
export function reminderSentLabel(daysBefore: number): string {
  if (daysBefore === 0) return "On the end date";
  return `${daysBefore} ${daysBefore === 1 ? "day" : "days"} before the end`;
}

/** Ended contracts stay on the "Expiring soon" panel this long. */
export const RECENTLY_ENDED_DAYS = 30;

/**
 * The dashboard's "Expiring soon": not renewed and not marked "Not
 * renewing", ending within `withinDays` (the furthest reminder day) or
 * ended in the last 30 days. Soonest (or longest ended) first.
 */
export function expiringSoon<T extends { endsOn: string; notRenewing: boolean; renewed: boolean }>(
  contracts: readonly T[],
  today: string,
  withinDays: number,
): (T & { daysLeft: number })[] {
  return contracts
    .filter((c) => !c.renewed && !c.notRenewing)
    .map((c) => ({ ...c, daysLeft: daysBetween(today, c.endsOn) }))
    .filter((c) => c.daysLeft >= -RECENTLY_ENDED_DAYS && c.daysLeft <= withinDays)
    .sort((a, b) => a.daysLeft - b.daysLeft);
}

/**
 * An asset's current cover per group: the contract in force today, else the
 * next one to start, else the one that ended last. Contracts are the asset's
 * own (any order).
 */
export function currentCover<T extends { kind: ContractKind; startsOn: string; endsOn: string }>(
  contracts: readonly T[],
  today: string,
): Partial<Record<ContractGroup, T>> {
  const out: Partial<Record<ContractGroup, T>> = {};
  for (const group of ["warranty", "maintenance"] as const) {
    const mine = contracts.filter((c) => contractGroup(c.kind) === group);
    const now = mine.find((c) => c.startsOn <= today && today <= c.endsOn);
    const next = mine.filter((c) => c.startsOn > today).sort((a, b) => a.startsOn.localeCompare(b.startsOn))[0];
    const last = mine.filter((c) => c.endsOn < today).sort((a, b) => b.endsOn.localeCompare(a.endsOn))[0];
    const pick = now ?? next ?? last;
    if (pick) out[group] = pick;
  }
  return out;
}
