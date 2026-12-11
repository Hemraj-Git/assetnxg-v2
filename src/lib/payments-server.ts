import "server-only";

import { myApprovalsFor } from "@/lib/approvals-server";
import { mapLimit } from "@/lib/map-limit";
import { BANK_COLUMNS, bankFromRow, bankText } from "@/lib/bank-details";
import {
  CRITERIA,
  isDue,
  isPaymentDue,
  leftToRequest,
  type DocumentStatus,
  type PaymentDue,
  type PaymentStatus,
  type Ratings,
  type SchedulePart,
  type VendorRating,
} from "@/lib/payments";
import { FORMER_MEMBER, loadPeopleNames } from "@/lib/people-names";
import type { ApprovalStatus, PaymentMode, PoStatus } from "@/lib/procurement";
import { loadProcurementFiles, type ProcurementFile } from "@/lib/purchase-orders-server";
import type { createClient } from "@/lib/supabase/server";

// Payments, document checks and vendor evaluations as the desk and the phone
// show them (owner, 01-12-2026). RLS decides what a person sees: requesters
// and HODs see no payments, so every list is simply empty for them.

type Supabase = Awaited<ReturnType<typeof createClient>>;

export type PaymentRow = {
  id: string;
  code: string;
  status: PaymentStatus;
  amount: number;
  paid: number;
  poId: string;
  poCode: string;
  vendorName: string;
  title: string;
  departmentId: string | null;
  partLabel: string;
  requestedAt: string;
  requestedById: string | null;
  requestedBy: string;
  /** The step waiting for a decision, e.g. "Dean". */
  currentStep: string | null;
  /** The pending step I can decide, if any. */
  myApprovalId: string | null;
};

export type PaymentMade = {
  id: string;
  kind: "payment" | "reversal";
  paidOn: string;
  mode: PaymentMode | null;
  reference: string | null;
  gross: number;
  tds: number;
  net: number;
  remarks: string | null;
  recordedBy: string;
  /** Already reversed. */
  reversed: boolean;
};

export type PaymentDetail = PaymentRow & {
  remarks: string | null;
  invoiceNo: string | null;
  invoiceDate: string | null;
  closedReason: string | null;
  poTotal: number;
  poStatus: PoStatus;
  /** What can be asked for on its part, this request's own amount included. */
  partLeft: number;
  bankDetails: string | null;
  /** How the PO says it is paid (owner, 10-12-2026: recording a payment starts from it). */
  poPaymentMode: PaymentMode | null;
  payments: PaymentMade[];
  approvals: { id: string; round: number; label: string; status: ApprovalStatus; routeNote: string | null; decidedByName: string | null; decidedAt: string | null; remarks: string | null }[];
  events: { id: string; at: string; summary: string; amount: number | null; actorName: string | null }[];
  files: ProcurementFile[];
  /** I asked for it or approved it, so someone else records the payment. */
  iTookPart: boolean;
};

const COLUMNS =
  "id, code, status, amount, po_id, part_id, remarks, invoice_no, invoice_date, requested_at, requested_by, round, approved_at, closed_reason";

/** The payment requests this person sees, newest first. */
export async function loadPayments(supabase: Supabase, orgId: string, poId?: string): Promise<PaymentRow[]> {
  let q = supabase.from("payment_requests").select(COLUMNS).eq("organization_id", orgId).order("requested_at", { ascending: false }).limit(2000);
  if (poId) q = q.eq("po_id", poId);
  const { data, error } = await q;
  if (error) throw new Error(`Could not load payments: ${error.message}`);
  const rows = data ?? [];
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const poIds = [...new Set(rows.map((r) => r.po_id))];
  const [pos, parts, made, pending, mine, names] = await Promise.all([
    supabase.from("purchase_orders").select("id, code, vendor_id, requisition_id").in("id", poIds),
    supabase.from("po_payment_parts").select("id, label").in("id", [...new Set(rows.map((r) => r.part_id))]),
    supabase.from("po_payments").select("payment_request_id, kind, gross").in("payment_request_id", ids),
    supabase.from("approvals").select("entity_id, label").eq("entity_table", "payment_requests").eq("status", "pending").in("entity_id", ids),
    myApprovalsFor(orgId, "payment_requests"),
    loadPeopleNames(supabase, rows.map((r) => r.requested_by)),
  ]);
  const [vendors, reqs] = await Promise.all([
    supabase.from("vendors").select("id, name").in("id", [...new Set((pos.data ?? []).map((p) => p.vendor_id))]),
    supabase.from("requisitions").select("id, title, department_id").in("id", [...new Set((pos.data ?? []).map((p) => p.requisition_id))]),
  ]);
  const po = new Map((pos.data ?? []).map((p) => [p.id, p]));
  const vendor = new Map((vendors.data ?? []).map((v) => [v.id, v.name]));
  const req = new Map((reqs.data ?? []).map((r) => [r.id, r]));
  const part = new Map((parts.data ?? []).map((p) => [p.id, p.label]));
  const step = new Map((pending.data ?? []).map((a) => [a.entity_id, a.label]));
  const myStep = mine;
  const paid = new Map<string, number>();
  for (const m of made.data ?? []) paid.set(m.payment_request_id, (paid.get(m.payment_request_id) ?? 0) + (m.kind === "payment" ? 1 : -1) * Math.round(Number(m.gross) * 100));
  return rows.map((r) => {
    const p = po.get(r.po_id);
    const q2 = p ? req.get(p.requisition_id) : undefined;
    return {
      id: r.id,
      code: r.code,
      status: r.status as PaymentStatus,
      amount: Number(r.amount),
      paid: (paid.get(r.id) ?? 0) / 100,
      poId: r.po_id,
      poCode: p?.code ?? "",
      vendorName: p ? (vendor.get(p.vendor_id) ?? "A vendor") : "A vendor",
      title: q2?.title ?? "",
      departmentId: q2?.department_id ?? null,
      partLabel: part.get(r.part_id) ?? "",
      requestedAt: r.requested_at,
      requestedById: r.requested_by,
      requestedBy: (r.requested_by && names.get(r.requested_by)) || FORMER_MEMBER,
      currentStep: step.get(r.id) ?? null,
      myApprovalId: myStep.get(r.id) ?? null,
    };
  });
}

export async function loadPayment(supabase: Supabase, orgId: string, id: string, me: string): Promise<PaymentDetail | null> {
  const { data: r, error } = await supabase.from("payment_requests").select(COLUMNS).eq("organization_id", orgId).eq("id", id).maybeSingle();
  if (error) throw new Error(`Could not load the payment: ${error.message}`);
  if (!r) return null;
  const [rows, po, schedule, made, approvals, events, files] = await Promise.all([
    loadPayments(supabase, orgId, r.po_id),
    supabase.from("purchase_orders").select("total, status, vendor_id, payment_mode").eq("id", r.po_id).maybeSingle(),
    loadSchedule(supabase, orgId, r.po_id),
    supabase.from("po_payments").select("id, kind, reverses_id, paid_on, mode, reference, gross, tds, net, remarks, recorded_by").eq("payment_request_id", id).order("created_at"),
    supabase
      .from("approvals")
      .select("id, round, label, status, route_note, decided_by, decided_at, remarks")
      .eq("entity_table", "payment_requests")
      .eq("entity_id", id)
      .order("round", { ascending: false })
      .order("position"),
    supabase.from("payment_events").select("id, at, summary, amount, actor_id, kind").eq("payment_request_id", id).order("at"),
    loadProcurementFiles(supabase, [id]),
  ]);
  const row = rows.find((x) => x.id === id);
  if (!row) return null;
  const bank = po.data ? await supabase.from("vendor_bank_details").select(BANK_COLUMNS).eq("vendor_id", po.data.vendor_id).maybeSingle() : { data: null };
  const names = await loadPeopleNames(supabase, [
    ...(made.data ?? []).map((m) => m.recorded_by),
    ...(approvals.data ?? []).map((a) => a.decided_by),
    ...(events.data ?? []).map((e) => e.actor_id),
  ]);
  const person = (u: string | null) => (u ? (names.get(u) ?? FORMER_MEMBER) : FORMER_MEMBER);
  const reversed = new Set((made.data ?? []).map((m) => m.reverses_id).filter(Boolean));
  const part = schedule.find((p) => p.id === r.part_id);
  const counts = row.status !== "rejected" && row.status !== "cancelled";
  return {
    ...row,
    remarks: r.remarks,
    invoiceNo: r.invoice_no,
    invoiceDate: r.invoice_date,
    closedReason: r.closed_reason,
    poTotal: Number(po.data?.total ?? 0),
    poStatus: (po.data?.status ?? "closed") as PoStatus,
    partLeft: part ? Math.round((leftToRequest(part) + (counts ? row.amount : 0)) * 100) / 100 : row.amount,
    bankDetails: bankText(bankFromRow(bank.data ?? null)),
    poPaymentMode: (po.data?.payment_mode as PaymentMode | null) ?? null,
    payments: (made.data ?? []).map((m) => ({
      id: m.id,
      kind: m.kind === "reversal" ? "reversal" : "payment",
      paidOn: m.paid_on,
      mode: (m.mode as PaymentMode | null) ?? null,
      reference: m.reference,
      gross: Number(m.gross),
      tds: Number(m.tds),
      net: Number(m.net),
      remarks: m.remarks,
      recordedBy: person(m.recorded_by),
      reversed: reversed.has(m.id),
    })),
    approvals: (approvals.data ?? []).map((a) => ({
      id: a.id,
      round: a.round,
      label: a.label,
      status: a.status as ApprovalStatus,
      routeNote: a.route_note,
      decidedByName: a.decided_by ? person(a.decided_by) : null,
      decidedAt: a.decided_at,
      remarks: a.remarks,
    })),
    events: (events.data ?? []).map((e) => ({
      id: e.id,
      at: e.at,
      summary: e.summary,
      amount: e.amount === null ? null : Number(e.amount),
      actorName: e.actor_id ? person(e.actor_id) : null,
    })),
    files: files.get(id) ?? [],
    iTookPart:
      (events.data ?? []).some((e) => e.actor_id === me && (e.kind === "requested" || e.kind === "resubmitted")) ||
      (approvals.data ?? []).some((a) => a.decided_by === me && a.status === "approved"),
  };
}

/** How many payment schedules are read at once when the database can't
 *  give them all in one call (see loadSchedules). */
export const SCHEDULE_CONCURRENCY = 6;

/**
 * Many POs' payment schedules in one call (po_payment_schedules), for
 * people who see payments (the payments report, parts to ask for). Until
 * that function is in the database (a deploy before its migration), one PO
 * at a time, a few at once.
 */
export async function loadSchedules(supabase: Supabase, orgId: string, poIds: readonly string[]): Promise<Map<string, SchedulePart[]>> {
  const out = new Map<string, SchedulePart[]>(poIds.map((id) => [id, []]));
  if (!poIds.length) return out;
  const { data, error } = await supabase.rpc("po_payment_schedules", { p_org: orgId, p_pos: [...poIds] });
  if (error) {
    if (error.code !== "PGRST202") throw new Error(`Could not load the payment schedules: ${error.message}`);
    const each = await mapLimit(poIds, SCHEDULE_CONCURRENCY, (id) => loadSchedule(supabase, orgId, id));
    poIds.forEach((id, i) => out.set(id, each[i]));
    return out;
  }
  for (const r of data ?? []) {
    out.get(r.po_id)?.push({
      id: r.part_id,
      position: r.position,
      label: r.label,
      percent: Number(r.percent),
      amount: Number(r.amount),
      due: (isPaymentDue(r.due) ? r.due : "after_receipt") as PaymentDue,
      daysAfter: r.days_after ?? 0,
      dueDate: r.due_date,
      eventOn: r.event_on,
      payBy: r.pay_by,
      requested: Number(r.requested ?? 0),
      paid: Number(r.paid ?? 0),
    });
  }
  return out;
}

/** A PO's payment schedule, with what each part has. */
export async function loadSchedule(supabase: Supabase, orgId: string, poId: string): Promise<SchedulePart[]> {
  const [parts, state] = await Promise.all([
    supabase.from("po_payment_parts").select("id, position, label, percent, amount, due, days_after, due_date").eq("po_id", poId).order("position"),
    supabase.rpc("po_payment_schedule", { p_org: orgId, p_po: poId }),
  ]);
  const by = new Map((state.data ?? []).map((s) => [s.part_id, s]));
  return (parts.data ?? []).map((p) => {
    const s = by.get(p.id);
    return {
      id: p.id,
      position: p.position,
      label: p.label,
      percent: Number(p.percent),
      amount: Number(p.amount),
      due: (isPaymentDue(p.due) ? p.due : "after_receipt") as PaymentDue,
      daysAfter: p.days_after,
      dueDate: p.due_date,
      eventOn: s?.event_on ?? null,
      payBy: s?.pay_by ?? null,
      requested: Number(s?.requested ?? 0),
      paid: Number(s?.paid ?? 0),
    };
  });
}

export type PartToRequest = { poId: string; poCode: string; vendorName: string; title: string; part: SchedulePart; left: number; service: boolean };

const WITH_VENDOR = ["issued", "acknowledged", "part_received", "received"] as const;

/** Parts that are due and not asked for in full, on POs with the vendor. */
export async function loadPartsToRequest(supabase: Supabase, orgId: string, today: string): Promise<PartToRequest[]> {
  const { data: pos } = await supabase.from("purchase_orders").select("id, code, vendor_id, requisition_id").eq("organization_id", orgId).in("status", [...WITH_VENDOR]).order("issued_at").limit(500);
  if (!pos?.length) return [];
  const [vendors, reqs, schedules] = await Promise.all([
    supabase.from("vendors").select("id, name").in("id", [...new Set(pos.map((p) => p.vendor_id))]),
    supabase.from("requisitions").select("id, title, kind").in("id", [...new Set(pos.map((p) => p.requisition_id))]),
    loadSchedules(supabase, orgId, pos.map((p) => p.id)).then((by) => pos.map((p) => by.get(p.id) ?? [])),
  ]);
  const vendor = new Map((vendors.data ?? []).map((v) => [v.id, v.name]));
  const req = new Map((reqs.data ?? []).map((r) => [r.id, r]));
  return pos.flatMap((p, i) =>
    schedules[i]
      .filter((part) => isDue(part, today) && leftToRequest(part) > 0)
      .map((part) => ({
        poId: p.id,
        poCode: p.code,
        vendorName: vendor.get(p.vendor_id) ?? "A vendor",
        title: req.get(p.requisition_id)?.title ?? "",
        part,
        left: leftToRequest(part),
        service: req.get(p.requisition_id)?.kind === "service",
      })),
  );
}

// ── Document checks ────────────────────────────────────────────────────────
export type DocumentCheck = {
  id: string;
  heading: string;
  label: string;
  status: DocumentStatus;
  note: string | null;
  decidedByName: string | null;
  decidedAt: string | null;
  files: ProcurementFile[];
};

export async function loadDocumentChecks(supabase: Supabase, poId: string): Promise<DocumentCheck[]> {
  const { data } = await supabase.from("po_document_checks").select("id, heading, label, status, note, decided_by, decided_at").eq("po_id", poId).order("position");
  const rows = data ?? [];
  const [names, files] = await Promise.all([loadPeopleNames(supabase, rows.map((d) => d.decided_by)), loadProcurementFiles(supabase, rows.map((d) => d.id))]);
  return rows.map((d) => ({
    id: d.id,
    heading: d.heading,
    label: d.label,
    status: d.status as DocumentStatus,
    note: d.note,
    decidedByName: d.decided_by ? (names.get(d.decided_by) ?? FORMER_MEMBER) : null,
    decidedAt: d.decided_at,
    files: files.get(d.id) ?? [],
  }));
}

// ── Vendor evaluation ──────────────────────────────────────────────────────
export type Evaluation = {
  id: string;
  poId: string;
  poCode: string;
  ratings: Ratings;
  average: number;
  remarks: string;
  evaluatedBy: string;
  evaluatedAt: string;
  correctedBy: string | null;
  correctedAt: string | null;
};

const EVAL = "id, po_id, vendor_id, quality, price, delivery, support, compliance, past_performance, average, remarks, evaluated_by, evaluated_at, corrected_by, corrected_at";

/** The evaluations this person sees (procurement roles and Admins), newest first. */
export async function loadEvaluations(supabase: Supabase, orgId: string, only: { vendorIds?: readonly string[] } = {}): Promise<(Evaluation & { vendorId: string })[]> {
  if (only.vendorIds && !only.vendorIds.length) return [];
  let q = supabase.from("vendor_evaluations").select(EVAL).eq("organization_id", orgId).order("evaluated_at", { ascending: false }).limit(5000);
  if (only.vendorIds) q = q.in("vendor_id", [...only.vendorIds]);
  const { data } = await q;
  const rows = data ?? [];
  if (!rows.length) return [];
  const [pos, names] = await Promise.all([
    supabase.from("purchase_orders").select("id, code").in("id", rows.map((e) => e.po_id)),
    loadPeopleNames(supabase, rows.flatMap((e) => [e.evaluated_by, e.corrected_by])),
  ]);
  const code = new Map((pos.data ?? []).map((p) => [p.id, p.code]));
  return rows.map((e) => ({
    id: e.id,
    vendorId: e.vendor_id,
    poId: e.po_id,
    poCode: code.get(e.po_id) ?? "",
    ratings: Object.fromEntries(CRITERIA.map((c) => [c, e[c]])) as Ratings,
    average: Number(e.average),
    remarks: e.remarks,
    evaluatedBy: (e.evaluated_by && names.get(e.evaluated_by)) || FORMER_MEMBER,
    evaluatedAt: e.evaluated_at,
    correctedBy: e.corrected_by ? (names.get(e.corrected_by) ?? FORMER_MEMBER) : null,
    correctedAt: e.corrected_at,
  }));
}

/** Each quoting vendor's rating, for the quotation comparison. The database
 *  gives it to the procurement roles, Admins and whoever selects (the HOD);
 *  empty for everyone else. */
export async function loadVendorRatings(supabase: Supabase, orgId: string, requisitionId: string): Promise<Record<string, VendorRating>> {
  const { data, error } = await supabase.rpc("vendor_ratings_for_requisition", { p_org: orgId, p_requisition: requisitionId });
  // The comparison works without it, so a failure is logged, not shown.
  if (error) console.error("vendor_ratings_for_requisition:", error.message);
  return Object.fromEntries((data ?? []).map((v) => [v.vendor_id, { average: v.average === null ? null : Number(v.average), rated: v.rated, orders: v.orders }]));
}
