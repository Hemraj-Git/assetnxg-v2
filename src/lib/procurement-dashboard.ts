import type { PoStatus, RequisitionStatus } from "@/lib/procurement";
import { PO_STATUS_LABEL, REQUISITION_STATUS_LABEL, isOpenPo, urgentClock } from "@/lib/procurement";
import { todayIso } from "@/lib/dates";
import type { Database } from "@/lib/supabase/database.types";

// The procurement dashboard (owner, 27-11-2026): what is waiting for each
// person, by role; the open requisitions by stage; this month's figures.
// Pure, so the desk page and the tests agree. The rows are what the person
// can see (RLS), so the counts are theirs.

type AppRole = Database["public"]["Enums"]["app_role"];

export type DashRequisition = {
  id: string;
  status: RequisitionStatus;
  urgent: boolean;
  estimatedTotal: number;
  requesterId: string | null;
  myApprovalId: string | null;
  myStage: string | null;
  /** Quotations received (not withdrawn). */
  liveQuotes: number;
  /** The HOD asked for more, and nothing has come since. */
  askedMore: boolean;
  /** A purchase order going ahead (not cancelled). */
  hasPo: boolean;
  submittedAt: string | null;
  closedAt: string | null;
};

export type DashPo = { id: string; status: PoStatus; total: number; issuedAt: string | null; myApprovalId: string | null; round: number };

export type DashInput = {
  me: string;
  roles: readonly AppRole[];
  minQuotes: number;
  requisitions: readonly DashRequisition[];
  pos: readonly DashPo[];
  /** Deliveries recorded but not marked received. */
  receiptsToMark: number;
  /** Accepted lines of received deliveries not yet in the inventory. */
  linesToStock: number;
  /** Requisitions with goods in the inventory not yet issued. */
  toIssue: number;
  /** Services sent to a vendor (owner, 28-11-2026): not checked yet, "not
   *  satisfactory", and "work done" waiting to be marked received. */
  services: { toAsk: number; notSatisfactory: number; toMark: number; /** With me to check. */ mineToCheck: number };
  /** Assets issued and not registered yet: mine, and everyone's. */
  toRegister: { mine: number; all: number };
  /** Payments (owner, 01-12-2026), as far as this person sees them. */
  payments: {
    /** Parts due and not asked for, and requests sent back. */
    toRequest: { count: number; amount: number };
    sentBack: number;
    /** Waiting for my approval. */
    mine: { count: number; amount: number };
    /** Approved, not paid in full. */
    toPay: { count: number; amount: number };
  };
  /** Documents still to come from vendors, and vendors to evaluate. */
  documentsToCheck: number;
  toEvaluate: number;
  /** For the 48-hour aim of urgent requests. */
  now: string;
};

export type Tile = { key: string; label: string; count: number; href: string; hint?: string; amount?: number };

const REQ = "/admin/procurement/requisitions";
const PO = "/admin/procurement/purchase-orders";
const PAY = "/admin/procurement/payments";
const q = (base: string, params: Record<string, string>) => `${base}?${new URLSearchParams(params).toString()}`;

/** "Waiting for you": the tiles for this person's roles, in the order they work. */
export function waitingTiles(input: DashInput): Tile[] {
  const has = (r: AppRole) => input.roles.includes(r);
  const reqs = input.requisitions;
  const tiles: Tile[] = [];

  const mine = reqs.filter((r) => r.myApprovalId);
  const selecting = mine.filter((r) => r.myStage === "selection");
  const deciding = mine.filter((r) => r.myStage !== "selection");
  if (deciding.length || has("dean") || has("director") || has("procurement_manager")) {
    tiles.push({
      key: "approve",
      label: "Waiting for your approval",
      count: deciding.length,
      amount: deciding.reduce((s, r) => s + r.estimatedTotal, 0),
      href: q(REQ, { view: "waiting" }),
      hint: deciding.some((r) => r.urgent) ? `${deciding.filter((r) => r.urgent).length} urgent` : undefined,
    });
  }
  if (selecting.length) {
    tiles.push({ key: "select", label: "Quotations for you to select", count: selecting.length, href: q(REQ, { view: "waiting" }) });
  }

  if (input.payments.mine.count) {
    tiles.push({ key: "pay-approve", label: "Payments for you to approve", count: input.payments.mine.count, amount: input.payments.mine.amount, href: q(PAY, { view: "waiting" }) });
  }
  if (input.services.mineToCheck) {
    tiles.push({ key: "check-work", label: "Work for you to check", count: input.services.mineToCheck, href: q(REQ, { view: "mine" }) });
  }
  if (input.toRegister.mine) {
    tiles.push({ key: "register", label: "Assets for you to register", count: input.toRegister.mine, href: "/admin/procurement/assets-to-register" });
  }
  const late = reqs.filter((r) => r.urgent && OPEN.includes(r.status) && r.submittedAt && urgentClock(r.submittedAt, null, new Date(input.now)).late).length;
  if (late) {
    tiles.push({ key: "late", label: "Urgent, past 48 hours", count: late, href: q(REQ, { view: "open", q: "Urgent" }) });
  }

  if (has("procurement_manager")) {
    tiles.push({
      key: "urgent-vendor",
      label: "Urgent: select the vendor",
      count: reqs.filter((r) => r.urgent && r.status === "need_approved").length,
      href: q(REQ, { view: "open", q: REQUISITION_STATUS_LABEL.need_approved }),
    });
    tiles.push({
      key: "po-generate",
      label: "Purchase orders to generate",
      count: reqs.filter((r) => r.status === "approved" && !r.hasPo).length,
      href: q(REQ, { view: "open", q: REQUISITION_STATUS_LABEL.approved }),
    });
    tiles.push({
      key: "po-back",
      label: "Purchase orders sent back by Accounts",
      count: input.pos.filter((p) => p.status === "draft" && p.round > 0).length,
      href: q(PO, { q: PO_STATUS_LABEL.draft }),
    });
  }

  if (has("procurement_executive") || has("procurement_manager")) {
    const standard = reqs.filter((r) => !r.urgent && r.status === "need_approved");
    const toCollect = standard.filter((r) => r.askedMore || r.liveQuotes < input.minQuotes);
    // Listed for the Executive, with what to do; the Manager finds them in progress.
    const where = has("procurement_executive") ? "/admin/procurement/waiting" : q(REQ, { view: "open", q: REQUISITION_STATUS_LABEL.need_approved });
    tiles.push({
      key: "quotes",
      label: "Quotations to collect",
      count: toCollect.length,
      href: where,
      hint: `At least ${input.minQuotes} each`,
    });
    tiles.push({
      key: "to-hod",
      label: "Ready to send to the HOD",
      count: standard.length - toCollect.length,
      href: where,
    });
    tiles.push({ key: "to-vendor", label: "Purchase orders to send to the vendor", count: input.pos.filter((p) => p.status === "approved").length, href: q(PO, { q: PO_STATUS_LABEL.approved }) });
    tiles.push({
      key: "due",
      label: "Deliveries due",
      count: input.pos.filter((p) => p.status === "issued" || p.status === "acknowledged" || p.status === "part_received").length,
      href: q(PO, {}),
    });
    // A service is checked by the requester; nothing is stocked.
    if (input.services.toAsk) tiles.push({ key: "service-ask", label: "Services: ask the requester to check", count: input.services.toAsk, href: q(PO, { q: "Service" }) });
    if (input.services.notSatisfactory) tiles.push({ key: "service-fix", label: "Services not satisfactory", count: input.services.notSatisfactory, href: q(PO, { q: "Service" }) });
    if (input.services.toMark) tiles.push({ key: "service-mark", label: "Services to mark received", count: input.services.toMark, href: q(PO, { q: "Service" }) });
    tiles.push({ key: "mark", label: "Deliveries to mark received", count: input.receiptsToMark, href: q(PO, {}) });
    tiles.push({ key: "stock", label: "Items to add to the inventory", count: input.linesToStock, href: q(PO, { q: PO_STATUS_LABEL.received }) });
    // Issuing happens on the purchase order, under "Issue to the requester".
    tiles.push({ key: "issue", label: "Requests to issue to the requester", count: input.toIssue, href: q(PO, {}) });
  }

  if (has("procurement_manager")) {
    tiles.push({ key: "pay-ask", label: "Payments to ask for", count: input.payments.toRequest.count, amount: input.payments.toRequest.amount, href: q(PAY, { view: "to_request" }) });
    if (input.payments.sentBack) tiles.push({ key: "pay-back", label: "Payments sent back", count: input.payments.sentBack, href: q(PAY, { view: "to_request" }) });
  }
  if (has("procurement_executive") || has("procurement_manager")) {
    tiles.push({ key: "documents", label: "Documents to check", count: input.documentsToCheck, href: q(PO, {}), hint: "On orders with a vendor" });
    if (input.toEvaluate) tiles.push({ key: "evaluate", label: "Vendors to evaluate", count: input.toEvaluate, href: q(PO, { view: "all" }) });
  }

  if (has("accounts")) {
    tiles.push({ key: "pay", label: "Payments to make", count: input.payments.toPay.count, amount: input.payments.toPay.amount, href: q(PAY, { view: "to_pay" }) });
    const waiting = input.pos.filter((p) => p.myApprovalId);
    tiles.push({
      key: "po-approve",
      label: "Purchase orders to approve",
      count: waiting.length,
      amount: waiting.reduce((s, p) => s + p.total, 0),
      href: q(PO, { q: PO_STATUS_LABEL.pending_approval }),
    });
  }

  if (has("admin") && input.toRegister.all) {
    tiles.push({ key: "register-all", label: "Assets waiting to be registered", count: input.toRegister.all, href: "/admin/procurement/assets-to-register" });
  }
  if (has("admin")) {
    tiles.push({ key: "open-req", label: "Requisitions in progress", count: reqs.filter((r) => OPEN.includes(r.status)).length, href: q(REQ, { view: "open" }) });
    tiles.push({ key: "open-po", label: "Purchase orders going ahead", count: input.pos.filter((p) => isOpenPo(p.status)).length, href: q(PO, {}) });
  }

  // One tile per key (a person can hold several roles).
  return tiles.filter((t, i) => tiles.findIndex((x) => x.key === t.key) === i);
}

const OPEN: readonly RequisitionStatus[] = ["submitted", "need_approved", "selection_pending", "spend_pending", "approved", "ordered"];

/** A staff member's own requests, on their overview (owner, 02-12-2026). */
export function staffTiles(input: DashInput): Tile[] {
  const mine = input.requisitions.filter((r) => r.requesterId === input.me);
  const tile = (key: string, label: string, count: number, extra: Record<string, string> = {}): Tile => ({ key, label, count, href: q(REQ, { view: "mine", ...extra }) });
  return [
    tile("mine-open", "In progress", mine.filter((r) => OPEN.includes(r.status)).length),
    tile("mine-ordered", "Ordered, on the way to you", mine.filter((r) => r.status === "ordered").length, { q: REQUISITION_STATUS_LABEL.ordered }),
    tile("mine-back", "Sent back to you", mine.filter((r) => r.status === "returned").length, { q: REQUISITION_STATUS_LABEL.returned }),
    tile("mine-draft", "Drafts, not sent", mine.filter((r) => r.status === "draft").length, { q: REQUISITION_STATUS_LABEL.draft }),
  ];
}

/** The open requisitions by stage: four groups, in the order they happen. */
export const PIPELINE: readonly { key: string; label: string; statuses: readonly RequisitionStatus[] }[] = [
  { key: "need", label: "Need being approved", statuses: ["submitted"] },
  { key: "quotes", label: "Quotations and selection", statuses: ["need_approved", "selection_pending"] },
  { key: "approval", label: "Purchase approval and PO", statuses: ["spend_pending", "approved"] },
  { key: "ordered", label: "Ordered, to receive and issue", statuses: ["ordered"] },
];

export function pipeline(reqs: readonly DashRequisition[]): { key: string; label: string; value: number }[] {
  return PIPELINE.map((g) => ({ key: g.key, label: g.label, value: reqs.filter((r) => g.statuses.includes(r.status)).length }));
}

/** This month (IST): value sent to vendors, requests completed, the average
 *  days from sending a request to completing it (last 90 days), urgent open. */
export function monthFigures(input: DashInput, monthStartIso: string, today: string, timeZone = "Asia/Kolkata"): { ordered: number; completed: number; avgDays: number | null; urgentOpen: number } {
  // Days follow the client's time zone, never UTC (CLAUDE.md).
  const day = (ts: string | null) => (ts ? todayIso(timeZone, new Date(ts)) : null);
  const ordered = input.pos
    .filter((p) => p.status !== "cancelled" && p.issuedAt && (day(p.issuedAt) ?? "") >= monthStartIso)
    .reduce((s, p) => s + p.total, 0);
  const done = input.requisitions.filter((r) => r.status === "completed" && r.closedAt);
  const completed = done.filter((r) => (day(r.closedAt) ?? "") >= monthStartIso).length;
  const since = new Date(`${today}T00:00:00Z`).getTime() - 90 * 86_400_000;
  const spans = done
    .filter((r) => r.submittedAt && new Date(r.closedAt!).getTime() >= since)
    .map((r) => (new Date(r.closedAt!).getTime() - new Date(r.submittedAt!).getTime()) / 86_400_000);
  const avgDays = spans.length ? Math.round((spans.reduce((a, b) => a + b, 0) / spans.length) * 10) / 10 : null;
  const urgentOpen = input.requisitions.filter((r) => r.urgent && OPEN.includes(r.status)).length;
  return { ordered, completed, avgDays, urgentOpen };
}

/** "2026-11-01" for any day in November (the month's first day). */
export const monthStart = (iso: string) => `${iso.slice(0, 7)}-01`;
