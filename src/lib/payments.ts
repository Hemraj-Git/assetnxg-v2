import { formatDate } from "@/lib/dates";
import { parseAmount, type Tone } from "@/lib/procurement";

// Procurement payments and vendor evaluation (owner, 01-12-2026). Pure rules
// shared by the desk, the phone and the tests; the database decides again.

// ── The payment schedule ───────────────────────────────────────────────────
export const PAYMENT_DUES = ["advance", "on_dispatch", "on_delivery", "after_receipt", "on_date"] as const;
export type PaymentDue = (typeof PAYMENT_DUES)[number];
export const PAYMENT_DUE_LABEL: Record<PaymentDue, string> = {
  advance: "In advance, before delivery",
  on_dispatch: "On dispatch",
  on_delivery: "On delivery",
  after_receipt: "After everything is received",
  on_date: "On a date",
};
export const isPaymentDue = (v: unknown): v is PaymentDue => (PAYMENT_DUES as readonly unknown[]).includes(v);

/** A service isn't dispatched or delivered. */
export function duesFor(service: boolean): { value: PaymentDue; label: string }[] {
  return PAYMENT_DUES.filter((d) => !service || (d !== "on_dispatch" && d !== "on_delivery")).map((d) => ({
    value: d,
    label: service && d === "after_receipt" ? "After the work is accepted" : service && d === "advance" ? "In advance, before the work" : PAYMENT_DUE_LABEL[d],
  }));
}

export const MAX_PARTS = 10;

/** One part as typed: percent "33.33", days "15", date DD-MM-YYYY. */
export type PartDraft = { label: string; percent: string; due: PaymentDue; days: string; date: string };

/** A stored plan's parts, read leniently. */
export function readPlanParts(raw: unknown): PartDraft[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((x) => {
    const p = x as { label?: unknown; percent?: unknown; due?: unknown; days?: unknown } | null;
    return p && typeof p === "object" && typeof p.label === "string" && isPaymentDue(p.due)
      ? [{ label: p.label, percent: String(p.percent ?? ""), due: p.due, days: String(p.days ?? 0), date: "" }]
      : [];
  });
}

/** A plan used on a service: dispatch and delivery become "after the work is accepted". */
export const planForKind = (parts: readonly PartDraft[], service: boolean): PartDraft[] =>
  parts.map((p) => (service && (p.due === "on_dispatch" || p.due === "on_delivery") ? { ...p, due: "after_receipt" } : { ...p }));

const PERCENT = /^\d{1,3}(\.\d{1,2})?$/;
// Hundredths of a percent, so 33.33 + 33.33 + 33.34 is exactly 100.
const hundredths = (s: string) => (PERCENT.test(s.trim()) ? Math.round(Number(s.trim()) * 100) : NaN);

/** The running total in percent, or null while one isn't a number. */
export function totalPercent(parts: readonly PartDraft[]): number | null {
  const sum = parts.reduce((n, p) => n + hundredths(p.percent), 0);
  return Number.isNaN(sum) ? null : sum / 100;
}

/** What is wrong with the schedule, or null. Plans can't name a date. */
export function scheduleProblem(parts: readonly PartDraft[], opts: { service?: boolean; plan?: boolean } = {}): string | null {
  if (parts.length < 1 || parts.length > MAX_PARTS) return `A payment schedule has 1 to ${MAX_PARTS} parts.`;
  for (const [i, p] of parts.entries()) {
    const n = `Part ${i + 1}`;
    if (!p.label.trim()) return `${n}: give it a name.`;
    if (p.label.trim().length > 80) return `${n}: keep the name under 80 characters.`;
    const h = hundredths(p.percent);
    if (!(h > 0 && h <= 10000)) return `${n}: the percentage is a number above 0, up to 100.`;
    if (opts.service && (p.due === "on_dispatch" || p.due === "on_delivery")) return `${n}: a service isn't dispatched or delivered.`;
    if (p.due === "on_date") {
      if (opts.plan) return `${n}: a plan can't name a date. Choose the date on the purchase order.`;
      if (!/^\d{2}-\d{2}-\d{4}$/.test(p.date.trim())) return `${n}: enter the date as DD-MM-YYYY.`;
    } else if (!/^\d{0,3}$/.test(p.days.trim()) || Number(p.days || 0) > 365) return `${n}: days after is a whole number, up to 365.`;
  }
  const total = totalPercent(parts);
  if (total !== 100) return `The parts add up to ${total ?? "?"}%. They must add up to 100%.`;
  return null;
}

/** The amounts as the database works them out: each part rounded to the
 *  paisa, the last takes what is left. Counted in paise, never in decimals. */
export function partAmounts(parts: readonly PartDraft[], total: number): number[] {
  const all = Math.round(total * 100);
  let left = all;
  return parts.map((p, i) => {
    const h = hundredths(p.percent);
    const paise = i === parts.length - 1 ? left : Number.isNaN(h) ? 0 : Math.round((all * h) / 10000);
    left -= paise;
    return paise / 100;
  });
}

/** "After everything is received, within 15 days"; "On 31-12-2026". */
export function dueText(p: { due: PaymentDue; daysAfter: number; dueDate: string | null }, service = false): string {
  if (p.due === "on_date") return `On ${p.dueDate ? formatDate(p.dueDate) : "a date"}`;
  const base = duesFor(service).find((d) => d.value === p.due)?.label ?? PAYMENT_DUE_LABEL[p.due];
  return p.daysAfter ? `${base}, within ${p.daysAfter} ${p.daysAfter === 1 ? "day" : "days"}` : base;
}

type TermsPart = { percent: number; due: PaymentDue; daysAfter: number; dueDate: string | null };
const percentText = (n: number) => `${Math.round(n * 100) / 100}%`;

/** The PO's "Payment terms" written from its schedule (audit L16,
 *  08-12-2026): "30% in advance, before delivery; 40% on delivery, within
 *  15 days; 30% after everything is received, within 30 days." */
export function scheduleTermsText(parts: readonly TermsPart[], service = false): string {
  if (!parts.length) return "";
  const line = (p: TermsPart) => {
    const due = dueText(p, service);
    return `${percentText(p.percent)} ${due.charAt(0).toLowerCase()}${due.slice(1)}`;
  };
  return `${parts.map(line).join("; ")}.`;
}

const NEW_LINE = String.fromCharCode(10);

/** The payment terms a PO shows (owner, 10-12-2026: the schedule decides
 *  them): written from its schedule, then any other payment notes. A PO sent
 *  to the vendor before this keeps the text it was sent with. */
export function poPaymentTermsText(po: {
  status: string;
  /** The text kept on the PO (older POs only). */
  paymentTerms: string | null;
  paymentNotes: string | null;
  schedule: readonly TermsPart[];
  service?: boolean;
}): string | null {
  const notes = po.paymentNotes?.trim() || null;
  const lines = (list: (string | null)[]) => list.filter(Boolean).join(NEW_LINE);
  if (po.paymentTerms?.trim() && po.status !== "draft") return lines([po.paymentTerms.trim(), notes]);
  return lines([scheduleTermsText(po.schedule, po.service ?? false), notes]) || null;
}

/** True when the payment terms text leaves out a share of the schedule,
 *  e.g. "100% within 30 days" on a 30 / 40 / 30 schedule. */
export function termsMissSchedule(text: string | null | undefined, parts: readonly Pick<TermsPart, "percent">[]): boolean {
  const t = (text ?? "").replace(/\s+%/g, "%");
  if (!t.trim() || !parts.length) return false;
  return parts.some((p) => !new RegExp(`(^|[^\\d.])${percentText(p.percent).replace(".", "\\.")}`).test(t));
}

// ── A part on its way to being paid ────────────────────────────────────────
export type SchedulePart = {
  id: string;
  position: number;
  label: string;
  percent: number;
  amount: number;
  due: PaymentDue;
  daysAfter: number;
  dueDate: string | null;
  /** The day it could first be asked for, or null while it isn't due. */
  eventOn: string | null;
  payBy: string | null;
  requested: number;
  paid: number;
};

const paise = (n: number) => Math.round(n * 100);
/** What can still be asked for on a part. */
export const leftToRequest = (p: Pick<SchedulePart, "amount" | "requested">) => Math.max(0, paise(p.amount) - paise(p.requested)) / 100;
export const isDue = (p: Pick<SchedulePart, "eventOn">, today: string) => p.eventOn !== null && p.eventOn <= today;

/** Where a part is, in plain words. */
export function partState(p: SchedulePart, today: string): { text: string; tone: Tone } {
  if (paise(p.paid) >= paise(p.amount)) return { text: "Paid", tone: "success" };
  if (paise(p.paid) > 0) return { text: "Part paid", tone: "info" };
  if (paise(p.requested) >= paise(p.amount) && p.amount > 0) return { text: "Asked for", tone: "info" };
  if (!isDue(p, today)) return { text: "Not due yet", tone: "neutral" };
  if (p.payBy && p.payBy < today) return { text: `Overdue since ${formatDate(p.payBy)}`, tone: "danger" };
  return { text: p.payBy && p.payBy > today ? `Due, pay by ${formatDate(p.payBy)}` : "Due now", tone: "warning" };
}

// ── Payment requests ───────────────────────────────────────────────────────
export type PaymentStatus = "pending_approval" | "sent_back" | "approved" | "part_paid" | "paid" | "rejected" | "cancelled";
export const PAYMENT_STATUS_LABEL: Record<PaymentStatus, string> = {
  pending_approval: "Waiting for approval",
  sent_back: "Sent back",
  approved: "To pay",
  part_paid: "Part paid",
  paid: "Paid",
  rejected: "Rejected",
  cancelled: "Cancelled",
};
export const PAYMENT_STATUS_TONE: Record<PaymentStatus, Tone> = {
  pending_approval: "info",
  sent_back: "warning",
  approved: "warning",
  part_paid: "info",
  paid: "success",
  rejected: "danger",
  cancelled: "neutral",
};

export type PaymentView = "to_request" | "waiting" | "to_pay" | "paid" | "all";
export const PAYMENT_VIEWS: readonly { key: PaymentView; label: string }[] = [
  { key: "to_request", label: "To request" },
  { key: "waiting", label: "Waiting for approval" },
  { key: "to_pay", label: "To pay" },
  { key: "paid", label: "Paid" },
  { key: "all", label: "All" },
];
export const parsePaymentView = (v: unknown): PaymentView | null => (PAYMENT_VIEWS.some((x) => x.key === v) ? (v as PaymentView) : null);

/** Which list a request is on. A request sent back is the Manager's to send again. */
export function inPaymentView(status: PaymentStatus, view: PaymentView): boolean {
  if (view === "to_request") return status === "sent_back";
  if (view === "waiting") return status === "pending_approval";
  if (view === "to_pay") return status === "approved" || status === "part_paid";
  if (view === "paid") return status === "paid";
  return true;
}

/** A typed amount for a payment, or what is wrong with it. */
export function readAmount(input: string, max: number, what = "amount"): { value: number } | { error: string } {
  const n = parseAmount(input);
  if (n === null || n === "bad" || n <= 0) return { error: `Enter the ${what} as a number, up to 2 decimals.` };
  if (paise(n) > paise(max)) return { error: `Only ${max.toFixed(2)} is left.` };
  return { value: n };
}

// ── What the vendor must provide ───────────────────────────────────────────
export type DocumentStatus = "pending" | "received" | "waived";
export const DOCUMENT_STATUS_LABEL: Record<DocumentStatus, string> = { pending: "Not yet", received: "Received", waived: "Not needed" };
export const DOCUMENT_STATUS_TONE: Record<DocumentStatus, Tone> = { pending: "warning", received: "success", waived: "neutral" };
/** "3 of 5 received, 1 not needed". */
export function documentsText(list: readonly { status: DocumentStatus }[]): string {
  const got = list.filter((d) => d.status === "received").length;
  const waived = list.filter((d) => d.status === "waived").length;
  return `${got} of ${list.length} received${waived ? `, ${waived} not needed` : ""}`;
}

// ── Vendor evaluation ──────────────────────────────────────────────────────
export const CRITERIA = ["quality", "price", "delivery", "support", "compliance", "past_performance"] as const;
export type Criterion = (typeof CRITERIA)[number];
export const CRITERION_LABEL: Record<Criterion, string> = {
  quality: "Product / Service Quality",
  price: "Price Competitiveness",
  delivery: "Delivery Capability",
  support: "Technical Support",
  compliance: "Compliance with Terms / Documentation",
  past_performance: "Past Performance",
};
/** Past Performance is empty on a vendor's first evaluation: there is no past to rate (owner, 01-12-2026). */
export type Ratings = Record<Exclude<Criterion, "past_performance">, number> & { past_performance: number | null };
/** The criteria to rate: without Past Performance when the vendor has no earlier evaluation. */
export const criteriaFor = (hasEarlier: boolean): Criterion[] => CRITERIA.filter((c) => hasEarlier || c !== "past_performance");

const r2 = (n: number) => Math.round(n * 100) / 100;
const mean = (list: readonly (number | null)[]): number | null => {
  const got = list.filter((n): n is number => n !== null);
  return got.length ? got.reduce((n, x) => n + x, 0) / got.length : null;
};
const orderMean = (r: Ratings) => mean(CRITERIA.map((c) => r[c]))!;
/** The average of the criteria rated, to 2 decimals. */
export const ratingAverage = (r: Ratings) => r2(orderMean(r));
/** A 1 anywhere is worth a look (the vendor isn't blocked). */
export const lowCriteria = (r: Ratings): Criterion[] => CRITERIA.filter((c) => r[c] === 1);

/** A vendor's figures over its evaluations, or null with none. Each order
 *  counts the same; a criterion never rated has no figure. */
export function vendorScore(list: readonly Ratings[]): { average: number; count: number; by: Ratings } | null {
  if (!list.length) return null;
  const by = Object.fromEntries(
    CRITERIA.map((c) => {
      const m = mean(list.map((r) => r[c]));
      return [c, m === null ? null : r2(m)];
    }),
  ) as Ratings;
  return { average: r2(mean(list.map(orderMean))!), count: list.length, by };
}

/** What a vendor's other orders say, beside its quotation. */
export type VendorRating = { average: number | null; rated: number; orders: number };
const ordersText = (n: number) => `${n} ${n === 1 ? "order" : "orders"}`;
/** Never a figure for a vendor nobody has rated: not 0, not an average. */
export function vendorRatingText(v: VendorRating): string {
  if (v.average !== null && v.rated > 0) return `${v.average.toFixed(2)} of 5 (${ordersText(v.rated)})`;
  return v.orders > 0 ? `Not rated yet (${ordersText(v.orders)})` : "New vendor, no orders yet";
}

/** The evaluations of a vendor made before this one (all of them while it
 *  hasn't been made). `list` is newest first. */
export function earlierThan<T extends { poId: string }>(list: readonly T[], poId: string): T[] {
  const at = list.findIndex((e) => e.poId === poId);
  return list.slice(at + 1);
}
