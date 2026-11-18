import type { Database } from "@/lib/supabase/database.types";

// Service requests (02 "Service requests"; 03 §5). The database stamps the
// requester, locks the priority, sets the deadline from the client's SLA
// hours and moves the request with its job; these helpers explain it.
// Owner decision 18-11-2026: no Escalated status.

export type RequestKind = Database["public"]["Enums"]["request_kind"];
export type RequestStatus = Database["public"]["Enums"]["request_status"];

/** The form offers these two; the others come from v1 data. */
export const FORM_KINDS = ["maintenance", "housekeeping"] as const satisfies readonly RequestKind[];

export const REQUEST_KIND_LABEL: Record<RequestKind, string> = {
  maintenance: "Maintenance",
  housekeeping: "Housekeeping",
  cleaning: "Cleaning",
  it_support: "IT support",
  general: "General",
};

export const REQUEST_STATUS_LABEL: Record<RequestStatus, string> = {
  open: "Open",
  in_progress: "In progress",
  resolved: "Resolved",
  closed: "Closed",
};

export const REQUEST_STATUSES = ["open", "in_progress", "resolved", "closed"] as const satisfies readonly RequestStatus[];

export const requestModule = (k: RequestKind): "maintenance" | "housekeeping" =>
  k === "housekeeping" || k === "cleaning" ? "housekeeping" : "maintenance";

export const isActive = (s: RequestStatus) => s === "open" || s === "in_progress";

/** Past its SLA deadline and not yet resolved or closed. */
export function slaBreached(dueAt: string, status: RequestStatus, now: Date): boolean {
  return isActive(status) && new Date(dueAt).getTime() < now.getTime();
}

function span(ms: number): string {
  const mins = Math.max(1, Math.round(Math.abs(ms) / 60000));
  if (mins < 60) return `${mins} min`;
  const hours = Math.round(mins / 60);
  if (hours < 48) return `${hours} h`;
  return `${Math.round(hours / 24)} days`;
}

/** "Due in 3 h", "Overdue by 2 days"; "" once resolved or closed. */
export function slaText(dueAt: string, status: RequestStatus, now: Date): string {
  if (!isActive(status)) return "";
  const ms = new Date(dueAt).getTime() - now.getTime();
  return ms >= 0 ? `Due in ${span(ms)}` : `Overdue by ${span(ms)}`;
}

export type SlaHours = { critical: number; high: number; medium: number; low: number };
export const DEFAULT_SLA_HOURS: SlaHours = { critical: 4, high: 12, medium: 24, low: 48 };

export function readSlaHours(raw: unknown): SlaHours {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const pick = (k: keyof SlaHours) => (Number.isInteger(o[k]) && (o[k] as number) > 0 ? (o[k] as number) : DEFAULT_SLA_HOURS[k]);
  return { critical: pick("critical"), high: pick("high"), medium: pick("medium"), low: pick("low") };
}

/** A whole number of hours from 1 to 720, or an error. */
export function parseSlaHour(raw: string, label: string): number | { error: string } {
  const t = raw.trim();
  if (!/^\d+$/.test(t)) return { error: `Enter the hours for ${label} as a whole number.` };
  const n = Number(t);
  if (n < 1 || n > 720) return { error: `Hours for ${label} must be between 1 and 720 (30 days).` };
  return n;
}
