import "server-only";

import { loadPeopleNames } from "@/lib/people-names";
import { loadProcurementFiles, type ProcurementFile } from "@/lib/purchase-orders-server";
import type { ApprovalStatus, PoStatus, RequisitionStatus, Stage, UrgentBasis } from "@/lib/procurement";
import type { createClient } from "@/lib/supabase/server";

// Requisitions as the desk and the phone show them. RLS decides which ones a
// person sees; my_pending_approvals() says which steps they can decide now.

type Supabase = Awaited<ReturnType<typeof createClient>>;

export type RequisitionRow = {
  id: string;
  code: string;
  title: string;
  status: RequisitionStatus;
  urgent: boolean;
  departmentName: string;
  requesterId: string | null;
  requesterName: string;
  estimatedTotal: number;
  itemCount: number;
  neededBy: string | null;
  createdAt: string;
  submittedAt: string | null;
  /** The step waiting for a decision, e.g. "Procurement Manager review". */
  currentStep: string | null;
  /** The pending step I can decide, if any. */
  myApprovalId: string | null;
};

export type RequisitionItem = {
  id: string;
  lineNo: number;
  description: string;
  specs: string | null;
  quantity: number;
  unit: string;
  estUnitCost: number;
};

export type ApprovalStep = {
  id: string;
  round: number;
  stage: Stage;
  position: number;
  label: string;
  status: ApprovalStatus;
  routeNote: string | null;
  decidedByName: string | null;
  decidedAt: string | null;
  remarks: string | null;
};

export type QuotationLine = { requisitionItemId: string; unitPrice: number; taxPercent: number; lineTotal: number };

export type Quotation = {
  id: string;
  code: string;
  vendorId: string;
  vendorName: string;
  vendorRef: string | null;
  quotedOn: string | null;
  validUntil: string | null;
  deliveryDays: number | null;
  terms: string | null;
  matchesSpec: boolean;
  notes: string | null;
  subtotal: number;
  tax: number;
  total: number;
  status: "received" | "withdrawn";
  withdrawnReason: string | null;
  files: ProcurementFile[];
  lines: QuotationLine[];
};

export type RequisitionDetail = RequisitionRow & {
  justification: string | null;
  closedReason: string | null;
  round: number;
  urgentBasis: UrgentBasis | null;
  urgentImpact: string | null;
  chosenQuotationId: string | null;
  chosenReason: string | null;
  chosenAt: string | null;
  items: RequisitionItem[];
  /** Every step of every round, newest round first. */
  steps: ApprovalStep[];
  /** Received first, then withdrawn; each in number order. */
  quotations: Quotation[];
  /** Quotations needed before one is chosen (urgent: 1). */
  minQuotes: number;
  /** The purchase order going ahead (not cancelled), if any. */
  purchaseOrder: { id: string; code: string; status: PoStatus } | null;
  /** Goods received on its purchase order (not cancelled), for the requester's check. */
  receipts: {
    id: string;
    code: string;
    status: "draft" | "signed";
    receivedOn: string;
    requesterChecked: { ok: boolean; remarks: string | null } | null;
    lines: { description: string; unit: string; received: number; accepted: number; rejected: number; condition: string | null }[];
  }[];
};

const COLUMNS =
  "id, code, title, status, urgent, department_id, requester_id, estimated_total, needed_by, created_at, submitted_at, justification, closed_reason, round, urgent_basis, urgent_impact, chosen_quotation_id, chosen_reason, chosen_at";

async function mine(supabase: Supabase, orgId: string): Promise<Map<string, string>> {
  const { data, error } = await supabase.rpc("my_pending_approvals", { p_org: orgId });
  if (error) throw new Error(`Could not load your approvals: ${error.message}`);
  return new Map((data ?? []).filter((a) => a.entity_table === "requisitions").map((a) => [a.entity_id, a.approval_id]));
}

/** The requisitions this person can see (optionally only their own). */
export async function loadRequisitions(supabase: Supabase, orgId: string, opts: { requesterId?: string } = {}): Promise<RequisitionRow[]> {
  let q = supabase.from("requisitions").select(COLUMNS).eq("organization_id", orgId).order("created_at", { ascending: false }).limit(2000);
  if (opts.requesterId) q = q.eq("requester_id", opts.requesterId);
  const [reqs, depts, waiting] = await Promise.all([
    q,
    supabase.from("departments").select("id, name").eq("organization_id", orgId),
    mine(supabase, orgId),
  ]);
  if (reqs.error ?? depts.error) throw new Error(`Could not load requisitions: ${(reqs.error ?? depts.error)!.message}`);
  const rows = reqs.data ?? [];
  const ids = rows.map((r) => r.id);
  const [items, pending, names] = await Promise.all([
    ids.length ? supabase.from("requisition_items").select("requisition_id").in("requisition_id", ids) : Promise.resolve({ data: [], error: null }),
    ids.length
      ? supabase.from("approvals").select("entity_id, label").eq("entity_table", "requisitions").eq("status", "pending").in("entity_id", ids)
      : Promise.resolve({ data: [], error: null }),
    loadPeopleNames(supabase, rows.map((r) => r.requester_id)),
  ]);
  const count = new Map<string, number>();
  for (const i of items.data ?? []) count.set(i.requisition_id, (count.get(i.requisition_id) ?? 0) + 1);
  const step = new Map((pending.data ?? []).map((p) => [p.entity_id, p.label]));
  const dept = new Map((depts.data ?? []).map((d) => [d.id, d.name]));
  return rows.map((r) => ({
    id: r.id,
    code: r.code,
    title: r.title,
    status: r.status,
    urgent: r.urgent,
    departmentName: dept.get(r.department_id) ?? "—",
    requesterId: r.requester_id,
    requesterName: (r.requester_id && names.get(r.requester_id)) || "Someone who has left",
    estimatedTotal: Number(r.estimated_total),
    itemCount: count.get(r.id) ?? 0,
    neededBy: r.needed_by,
    createdAt: r.created_at,
    submittedAt: r.submitted_at,
    currentStep: step.get(r.id) ?? null,
    myApprovalId: waiting.get(r.id) ?? null,
  }));
}

/** One requisition with its items and approval history, or null. */
export async function loadRequisition(supabase: Supabase, orgId: string, id: string): Promise<RequisitionDetail | null> {
  const { data: r, error } = await supabase.from("requisitions").select(COLUMNS).eq("organization_id", orgId).eq("id", id).maybeSingle();
  if (error) throw new Error(`Could not load the requisition: ${error.message}`);
  if (!r) return null;
  const [items, steps, dept, waiting, quotes, settings, po] = await Promise.all([
    supabase.from("requisition_items").select("id, line_no, description, specs, quantity, unit, est_unit_cost").eq("requisition_id", id).order("line_no"),
    supabase
      .from("approvals")
      .select("id, round, stage, position, label, status, route_note, decided_by, decided_at, remarks")
      .eq("entity_table", "requisitions")
      .eq("entity_id", id)
      .order("round", { ascending: false })
      .order("stage")
      .order("position"),
    supabase.from("departments").select("name").eq("id", r.department_id).maybeSingle(),
    mine(supabase, orgId),
    supabase
      .from("quotations")
      .select("id, code, vendor_id, vendor_ref, quoted_on, valid_until, delivery_days, terms, matches_spec, notes, subtotal, tax, total, status, withdrawn_reason, quotation_items(requisition_item_id, unit_price, tax_percent, line_total)")
      .eq("requisition_id", id)
      .order("code"),
    supabase.from("procurement_settings").select("min_quotes").eq("organization_id", orgId).maybeSingle(),
    supabase.from("purchase_orders").select("id, code, status").eq("requisition_id", id).neq("status", "cancelled").maybeSingle(),
  ]);
  if (items.error ?? steps.error ?? quotes.error) throw new Error(`Could not load the requisition: ${(items.error ?? steps.error ?? quotes.error)!.message}`);
  const vendorIds = [...new Set((quotes.data ?? []).map((q) => q.vendor_id))];
  const [vendors, quoteFiles, receipts] = await Promise.all([
    vendorIds.length ? supabase.from("vendors").select("id, name").in("id", vendorIds) : Promise.resolve({ data: [] as { id: string; name: string }[] }),
    loadProcurementFiles(supabase, (quotes.data ?? []).map((q) => q.id)),
    po.data
      ? supabase
          .from("goods_receipts")
          .select("id, code, status, received_on, requester_checked_at, requester_ok, requester_remarks, goods_receipt_items(po_item_id, received_qty, accepted_qty, rejected_qty, condition)")
          .eq("po_id", po.data.id)
          .neq("status", "cancelled")
          .order("created_at")
      : Promise.resolve({ data: [] }),
  ]);
  const vendorName = new Map((vendors.data ?? []).map((v) => [v.id, v.name]));
  const poLines = po.data && (receipts.data ?? []).length
    ? await supabase.from("po_items").select("id, description, unit").eq("po_id", po.data.id)
    : { data: [] as { id: string; description: string; unit: string }[] };
  const poLine = new Map((poLines.data ?? []).map((l) => [l.id, l]));
  const names = await loadPeopleNames(supabase, [r.requester_id, ...(steps.data ?? []).map((s) => s.decided_by)]);
  const list = steps.data ?? [];
  return {
    id: r.id,
    code: r.code,
    title: r.title,
    status: r.status,
    urgent: r.urgent,
    departmentName: dept.data?.name ?? "—",
    requesterId: r.requester_id,
    requesterName: (r.requester_id && names.get(r.requester_id)) || "Someone who has left",
    estimatedTotal: Number(r.estimated_total),
    itemCount: (items.data ?? []).length,
    neededBy: r.needed_by,
    createdAt: r.created_at,
    submittedAt: r.submitted_at,
    currentStep: list.find((s) => s.status === "pending")?.label ?? null,
    myApprovalId: waiting.get(r.id) ?? null,
    justification: r.justification,
    closedReason: r.closed_reason,
    round: r.round,
    urgentBasis: (r.urgent_basis as UrgentBasis | null) ?? null,
    urgentImpact: r.urgent_impact,
    chosenQuotationId: r.chosen_quotation_id,
    chosenReason: r.chosen_reason,
    chosenAt: r.chosen_at,
    minQuotes: r.urgent ? 1 : (settings.data?.min_quotes ?? 2),
    purchaseOrder: po.data ? { id: po.data.id, code: po.data.code, status: po.data.status } : null,
    receipts: (receipts.data ?? []).map((g) => ({
      id: g.id,
      code: g.code,
      status: g.status as "draft" | "signed",
      receivedOn: g.received_on,
      requesterChecked: g.requester_checked_at ? { ok: Boolean(g.requester_ok), remarks: g.requester_remarks } : null,
      lines: (g.goods_receipt_items ?? [])
        .filter((l) => Number(l.received_qty) > 0)
        .map((l) => ({
          description: poLine.get(l.po_item_id)?.description ?? "—",
          unit: poLine.get(l.po_item_id)?.unit ?? "",
          received: Number(l.received_qty),
          accepted: Number(l.accepted_qty),
          rejected: Number(l.rejected_qty),
          condition: l.condition,
        })),
    })),
    quotations: (quotes.data ?? [])
      .map((q) => ({
        id: q.id,
        code: q.code,
        vendorId: q.vendor_id,
        vendorName: vendorName.get(q.vendor_id) ?? "A vendor",
        vendorRef: q.vendor_ref,
        quotedOn: q.quoted_on,
        validUntil: q.valid_until,
        deliveryDays: q.delivery_days,
        terms: q.terms,
        matchesSpec: q.matches_spec,
        notes: q.notes,
        subtotal: Number(q.subtotal),
        tax: Number(q.tax),
        total: Number(q.total),
        status: q.status as Quotation["status"],
        withdrawnReason: q.withdrawn_reason,
        files: quoteFiles.get(q.id) ?? [],
        lines: (q.quotation_items ?? []).map((l) => ({
          requisitionItemId: l.requisition_item_id,
          unitPrice: Number(l.unit_price),
          taxPercent: Number(l.tax_percent),
          lineTotal: Number(l.line_total),
        })),
      }))
      .sort((a, b) => (a.status === b.status ? a.code.localeCompare(b.code) : a.status === "received" ? -1 : 1)),
    items: (items.data ?? []).map((i) => ({
      id: i.id,
      lineNo: i.line_no,
      description: i.description,
      specs: i.specs,
      quantity: Number(i.quantity),
      unit: i.unit,
      estUnitCost: Number(i.est_unit_cost),
    })),
    steps: list.map((s) => ({
      id: s.id,
      round: s.round,
      stage: s.stage as Stage,
      position: s.position,
      label: s.label,
      status: s.status as ApprovalStatus,
      routeNote: s.route_note,
      decidedByName: s.decided_by ? (names.get(s.decided_by) ?? "Someone who has left") : null,
      decidedAt: s.decided_at,
      remarks: s.remarks,
    })),
  };
}
