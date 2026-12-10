import "server-only";

import { askedForMore, hasRoleWork } from "@/lib/next-step";
import { loadPeopleNames } from "@/lib/people-names";
import { loadDocumentChecks, loadVendorRatings, type DocumentCheck } from "@/lib/payments-server";
import type { VendorRating } from "@/lib/payments";
import { loadProcurementFiles, type ProcurementFile } from "@/lib/purchase-orders-server";
import { storedAssetFields, type AssetField } from "@/lib/categories";
import type { ApprovalStage, ApprovalStatus, ItemType, PoStatus, RequestKind, RequisitionStatus, SpendStep, UrgentBasis } from "@/lib/procurement";
import type { createClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/database.types";

// Requisitions as the desk and the phone show them. RLS decides which ones a
// person sees; my_pending_approvals() says which steps they can decide now.

type Supabase = Awaited<ReturnType<typeof createClient>>;

export type RequisitionRow = {
  id: string;
  code: string;
  title: string;
  status: RequisitionStatus;
  /** Goods or a service (owner, 28-11-2026). */
  kind: RequestKind;
  urgent: boolean;
  departmentId: string;
  departmentName: string;
  requesterId: string | null;
  requesterName: string;
  estimatedTotal: number;
  itemCount: number;
  neededBy: string | null;
  createdAt: string;
  submittedAt: string | null;
  /** When it was completed, rejected or withdrawn (the urgent clock stops). */
  closedAt: string | null;
  /** The step waiting for a decision, e.g. "Dean". */
  currentStep: string | null;
  /** The pending step I can decide, if any. */
  myApprovalId: string | null;
  /** Its stage: "selection" means I select a quotation (the HOD). */
  myStage: ApprovalStage | null;
  /** Quotations received, not withdrawn (read while they are collected). */
  liveQuotes: number;
  /** The HOD asked for more quotations, and nothing has come since. */
  askedMore: boolean;
  /** A purchase order going ahead (not cancelled). */
  hasPo: boolean;
  /** Its purchase order's status, when RLS shows it (the list's journey). */
  poStatus: PoStatus | null;
  /** When the step it is at began. */
  waitingSince: string;
};

export type RequisitionItem = {
  id: string;
  lineNo: number;
  description: string;
  specs: string | null;
  quantity: number;
  unit: string;
  estUnitCost: number;
  /** The store item it goes into (set at the receipt). */
  spareId: string | null;
  /** Accepted on signed receipts. */
  accepted: number;
  /** Already issued to the requester. */
  issued: number;
  itemType: ItemType;
  /** Services: where the work is done. */
  roomId: string | null;
  roomName: string | null;
};

/** An asset issued to the requester, waiting for them to say where it is
 *  and its details (owner, 28-11-2026). */
export type UnitToRegister = {
  id: string;
  requisitionId: string;
  requesterId: string | null;
  issuedAt: string;
  /** The inventory item it came from. */
  name: string;
  spareCode: string;
  description: string;
  /** The sub-category's extra fields, and the values the item already has. */
  fields: AssetField[];
  specValues: Record<string, unknown>;
};

export type ApprovalStep = {
  id: string;
  round: number;
  stage: ApprovalStage;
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
  /** From the vendor's other orders; null for someone who may not see it
   *  (the procurement roles, Admins and whoever selects the quotation do). */
  vendorRating: VendorRating | null;
  files: ProcurementFile[];
  lines: QuotationLine[];
};

export type GoodsIssue = {
  id: string;
  code: string;
  issuedAt: string;
  issuedByName: string | null;
  note: string | null;
  lines: { description: string; unit: string; quantity: number }[];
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
  /** Every step of every round, newest round first, in the order they ran. */
  steps: ApprovalStep[];
  /** Received first, then withdrawn; each in number order. */
  quotations: Quotation[];
  /** Quotations needed before the HOD selects one (urgent: 1, chosen by the PM). */
  minQuotes: number;
  /** The purchase order going ahead (not cancelled), if any. */
  purchaseOrder: {
    id: string;
    code: string;
    status: PoStatus;
    deliverBy: string | null;
    acknowledgedOn: string | null;
    /** The latest date the vendor gave, and their latest update (owner, 28-11-2026). */
    expectedOn: string | null;
    latestUpdate: { kind: string; at: string; note: string | null } | null;
  } | null;
  /** Goods received on its purchase order (not cancelled). */
  receipts: {
    id: string;
    code: string;
    status: "draft" | "signed";
    receivedOn: string;
    lines: { description: string; unit: string; received: number; accepted: number; rejected: number; condition: string | null }[];
  }[];
  /** Goods issued to the requester, oldest first. */
  issues: GoodsIssue[];
  /** Every step, oldest first (owner, 27-11-2026). */
  events: RequisitionEvent[];
  /** What the vendor must provide on the order, and what has come (owner, 01-12-2026). */
  documents: DocumentCheck[];
  /** Assets issued to the requester and not yet registered by them. */
  toRegister: UnitToRegister[];
  /** A service: the requester's checks of the work (newest first) and the
   *  photos of it, on the purchase order. */
  serviceChecks: { id: string; status: "waiting" | "done" | "not_satisfactory"; askedAt: string; remarks: string | null; rating: number | null }[];
  servicePhotos: ProcurementFile[];
  /** The organisation's spend approvals for this route ("Who approves what"),
   *  to say who approves a selection before it is made. */
  spendSteps: SpendStep[];
};

export type RequisitionEvent = { id: string; at: string; kind: string; summary: string; amount: number | null; actorName: string | null };

const COLUMNS =
  "id, code, title, status, kind, urgent, department_id, requester_id, estimated_total, needed_by, created_at, submitted_at, closed_at, justification, closed_reason, round, urgent_basis, urgent_impact, chosen_quotation_id, chosen_reason, chosen_at";

/** Assets issued and not registered yet, oldest first, as far as RLS lets
 *  this person see (the requester, procurement and Admins). */
export async function loadUnitsToRegister(supabase: Supabase, orgId: string, requisitionId?: string): Promise<UnitToRegister[]> {
  let q = supabase
    .from("issued_units")
    .select("id, spare_id, requisition_item_id, requisition_id, requester_id, created_at")
    .eq("organization_id", orgId)
    .is("registered_at", null)
    .order("created_at")
    .limit(1000);
  if (requisitionId) q = q.eq("requisition_id", requisitionId);
  const { data: units } = await q;
  if (!units?.length) return [];
  const [spares, items] = await Promise.all([
    supabase.from("spares").select("id, code, name, sub_category_id, spec_values").in("id", [...new Set(units.map((u) => u.spare_id))]),
    supabase.from("requisition_items").select("id, description").in("id", [...new Set(units.map((u) => u.requisition_item_id))]),
  ]);
  const spareById = new Map((spares.data ?? []).map((x) => [x.id, x]));
  const subIds = [...new Set((spares.data ?? []).map((x) => x.sub_category_id))];
  const subs = subIds.length ? ((await supabase.from("sub_categories").select("id, asset_fields").in("id", subIds)).data ?? []) : [];
  const fieldsBySub = new Map(subs.map((x) => [x.id, storedAssetFields(x.asset_fields)]));
  const described = new Map((items.data ?? []).map((i) => [i.id, i.description]));
  return units.flatMap((u) => {
    const sp = spareById.get(u.spare_id);
    if (!sp) return [];
    return [
      {
        id: u.id,
        requisitionId: u.requisition_id,
        requesterId: u.requester_id,
        issuedAt: u.created_at,
        name: sp.name,
        spareCode: sp.code,
        description: described.get(u.requisition_item_id) ?? sp.name,
        fields: fieldsBySub.get(sp.sub_category_id) ?? [],
        specValues: (sp.spec_values ?? {}) as Record<string, unknown>,
      },
    ];
  });
}

async function mine(supabase: Supabase, orgId: string): Promise<Map<string, string>> {
  const { data, error } = await supabase.rpc("my_pending_approvals", { p_org: orgId });
  if (error) throw new Error(`Could not load your approvals: ${error.message}`);
  return new Map((data ?? []).filter((a) => a.entity_table === "requisitions").map((a) => [a.entity_id, a.approval_id]));
}

/** The requisitions this person can see (optionally only their own). */
export async function loadRequisitions(supabase: Supabase, orgId: string, opts: { requesterId?: string } = {}): Promise<RequisitionRow[]> {
  let q = supabase.from("requisitions").select(COLUMNS).eq("organization_id", orgId).order("created_at", { ascending: false }).limit(2000);
  if (opts.requesterId) q = q.eq("requester_id", opts.requesterId);
  const [reqs, depts, waiting, livePos] = await Promise.all([
    q,
    supabase.from("departments").select("id, name").eq("organization_id", orgId),
    mine(supabase, orgId),
    supabase.from("purchase_orders").select("requisition_id, status").eq("organization_id", orgId).neq("status", "cancelled"),
  ]);
  const poStatusOf = new Map((livePos.data ?? []).map((p) => [p.requisition_id, p.status as PoStatus]));
  if (reqs.error ?? depts.error) throw new Error(`Could not load requisitions: ${(reqs.error ?? depts.error)!.message}`);
  const rows = reqs.data ?? [];
  const ids = rows.map((r) => r.id);
  // Between approvals: the quotations being collected, or the PO to generate.
  const collecting = rows.filter((r) => r.status === "need_approved").map((r) => r.id);
  const between = [...collecting, ...rows.filter((r) => r.status === "approved").map((r) => r.id)];
  const [items, pending, names, quotes, decided, orders] = await Promise.all([
    ids.length ? supabase.from("requisition_items").select("requisition_id").in("requisition_id", ids) : Promise.resolve({ data: [], error: null }),
    ids.length
      ? supabase.from("approvals").select("id, entity_id, label, stage, pending_since").eq("entity_table", "requisitions").eq("status", "pending").in("entity_id", ids)
      : Promise.resolve({ data: [], error: null }),
    loadPeopleNames(supabase, rows.map((r) => r.requester_id)),
    collecting.length
      ? supabase.from("quotations").select("requisition_id, status, updated_at").eq("status", "received").in("requisition_id", collecting)
      : Promise.resolve({ data: [], error: null }),
    between.length
      ? supabase.from("approvals").select("entity_id, stage, status, round, decided_at").eq("entity_table", "requisitions").not("decided_at", "is", null).in("entity_id", between)
      : Promise.resolve({ data: [], error: null }),
    between.length
      ? supabase.from("purchase_orders").select("requisition_id").neq("status", "cancelled").in("requisition_id", between)
      : Promise.resolve({ data: [], error: null }),
  ]);
  // Without these the list would say the wrong next step.
  const failed = pending.error ?? quotes.error ?? decided.error ?? orders.error;
  if (failed) throw new Error(`Could not load requisitions: ${failed.message}`);
  const quotesOf = groupBy(quotes.data ?? [], (q) => q.requisition_id);
  const decidedOf = groupBy(decided.data ?? [], (d) => d.entity_id);
  const withPo = new Set((orders.data ?? []).map((p) => p.requisition_id));
  const since = new Map((pending.data ?? []).map((p) => [p.entity_id, p.pending_since]));
  const count = new Map<string, number>();
  for (const i of items.data ?? []) count.set(i.requisition_id, (count.get(i.requisition_id) ?? 0) + 1);
  const step = new Map((pending.data ?? []).map((p) => [p.entity_id, p.label]));
  const stageOf = new Map((pending.data ?? []).map((p) => [p.id, p.stage as ApprovalStage]));
  const dept = new Map((depts.data ?? []).map((d) => [d.id, d.name]));
  return rows.map((r) => {
    const myApprovalId = waiting.get(r.id) ?? null;
    return {
      id: r.id,
      code: r.code,
      title: r.title,
      status: r.status,
      kind: r.kind === "service" ? "service" : "goods",
      urgent: r.urgent,
      departmentId: r.department_id,
      departmentName: dept.get(r.department_id) ?? "—",
      requesterId: r.requester_id,
      requesterName: (r.requester_id && names.get(r.requester_id)) || "Someone who has left",
      estimatedTotal: Number(r.estimated_total),
      itemCount: count.get(r.id) ?? 0,
      neededBy: r.needed_by,
      createdAt: r.created_at,
      submittedAt: r.submitted_at,
      closedAt: r.closed_at,
      currentStep: step.get(r.id) ?? null,
      myApprovalId,
      myStage: myApprovalId ? (stageOf.get(myApprovalId) ?? null) : null,
      liveQuotes: (quotesOf.get(r.id) ?? []).length,
      askedMore: r.status === "need_approved" && askedForMore(r.round, decidedOf.get(r.id) ?? [], quotesOf.get(r.id) ?? []),
      hasPo: withPo.has(r.id),
      poStatus: poStatusOf.get(r.id) ?? null,
      waitingSince: since.get(r.id) ?? latest((decidedOf.get(r.id) ?? []).map((d) => d.decided_at)) ?? r.submitted_at ?? r.created_at,
    };
  });
}

function groupBy<T>(rows: readonly T[], key: (row: T) => string): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const row of rows) {
    const list = out.get(key(row));
    if (list) list.push(row);
    else out.set(key(row), [row]);
  }
  return out;
}

const latest = (times: readonly (string | null)[]): string | null =>
  times.reduce<string | null>((a, b) => (b !== null && (a === null || Date.parse(b) > Date.parse(a)) ? b : a), null);

/** How many requisitions a role's work waits on (not approvals): for the
 *  number in the menu. Reads nothing for people without such a role. */
export async function countRoleWork(supabase: Supabase, orgId: string, who: { me: string; roles: readonly Database["public"]["Enums"]["app_role"][] }): Promise<number> {
  if (!who.roles.includes("procurement_executive") && !who.roles.includes("procurement_manager")) return 0;
  const { data } = await supabase
    .from("requisitions")
    .select("id, status, urgent, requester_id")
    .eq("organization_id", orgId)
    .in("status", ["need_approved", "approved"])
    .limit(2000);
  const approved = (data ?? []).filter((r) => r.status === "approved").map((r) => r.id);
  const orders = approved.length
    ? await supabase.from("purchase_orders").select("requisition_id").neq("status", "cancelled").in("requisition_id", approved)
    : { data: [] as { requisition_id: string }[] };
  const withPo = new Set((orders.data ?? []).map((p) => p.requisition_id));
  return (data ?? []).filter((r) => hasRoleWork({ status: r.status, urgent: r.urgent, requesterId: r.requester_id, hasPo: withPo.has(r.id) }, who)).length;
}

/** One requisition with its items, approval history, quotations, receipts and issues, or null. */
export async function loadRequisition(supabase: Supabase, orgId: string, id: string): Promise<RequisitionDetail | null> {
  const { data: r, error } = await supabase.from("requisitions").select(COLUMNS).eq("organization_id", orgId).eq("id", id).maybeSingle();
  if (error) throw new Error(`Could not load the requisition: ${error.message}`);
  if (!r) return null;
  const [items, steps, dept, waiting, quotes, settings, po, issues, events, spend] = await Promise.all([
    supabase
      .from("requisition_items")
      .select("id, line_no, description, specs, quantity, unit, est_unit_cost, spare_id, issued_qty, item_type, room_id")
      .eq("requisition_id", id)
      .order("line_no"),
    supabase
      .from("approvals")
      .select("id, round, stage, position, label, status, route_note, decided_by, decided_at, remarks, pending_since")
      .eq("entity_table", "requisitions")
      .eq("entity_id", id)
      .order("round", { ascending: false })
      .order("created_at")
      .order("position"),
    supabase.from("departments").select("name").eq("id", r.department_id).maybeSingle(),
    mine(supabase, orgId),
    supabase
      .from("quotations")
      .select("id, code, vendor_id, vendor_ref, quoted_on, valid_until, delivery_days, terms, matches_spec, notes, subtotal, tax, total, status, withdrawn_reason, updated_at, quotation_items(requisition_item_id, unit_price, tax_percent, line_total)")
      .eq("requisition_id", id)
      .order("code"),
    supabase.from("procurement_settings").select("min_quotes").eq("organization_id", orgId).maybeSingle(),
    supabase.from("purchase_orders").select("id, code, status, deliver_by, acknowledged_on, expected_on").eq("requisition_id", id).neq("status", "cancelled").maybeSingle(),
    supabase
      .from("requisition_issues")
      .select("id, code, issued_at, issued_by, note, requisition_issue_items(requisition_item_id, quantity)")
      .eq("requisition_id", id)
      .order("issued_at"),
    supabase.from("requisition_events").select("id, at, kind, summary, amount, actor_id").eq("requisition_id", id).order("at").limit(500),
    supabase
      .from("approval_steps")
      .select("label, amount_from, amount_to")
      .eq("organization_id", orgId)
      .eq("stage", "spend")
      .eq("route", r.urgent ? "urgent" : "standard")
      .eq("active", true)
      .order("position"),
  ]);
  if (items.error ?? steps.error ?? quotes.error ?? issues.error) {
    throw new Error(`Could not load the requisition: ${(items.error ?? steps.error ?? quotes.error ?? issues.error)!.message}`);
  }
  const [units, rooms, checks, poFiles, lastUpdate] = await Promise.all([
    loadUnitsToRegister(supabase, orgId, id),
    (() => {
      const ids = [...new Set((items.data ?? []).flatMap((i) => (i.room_id ? [i.room_id] : [])))];
      return ids.length ? supabase.from("rooms").select("id, name, code").in("id", ids) : Promise.resolve({ data: [] as { id: string; name: string; code: string }[] });
    })(),
    r.kind === "service"
      ? supabase.from("service_checks").select("id, status, asked_at, remarks, rating").eq("requisition_id", id).order("asked_at", { ascending: false })
      : Promise.resolve({ data: [] as { id: string; status: string; asked_at: string; remarks: string | null; rating: number | null }[] }),
    r.kind === "service" && po.data ? loadProcurementFiles(supabase, [po.data.id]) : Promise.resolve(new Map<string, ProcurementFile[]>()),
    po.data
      ? supabase.from("po_vendor_updates").select("kind, at, note").eq("po_id", po.data.id).order("at", { ascending: false }).limit(1).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const roomName = new Map((rooms.data ?? []).map((x) => [x.id, `${x.name} (${x.code})`]));
  const vendorIds = [...new Set((quotes.data ?? []).map((q) => q.vendor_id))];
  const [ratings, documents, vendors, quoteFiles, receipts, poLines] = await Promise.all([
    vendorIds.length ? loadVendorRatings(supabase, orgId, id) : Promise.resolve<Record<string, VendorRating>>({}),
    po.data ? loadDocumentChecks(supabase, po.data.id) : Promise.resolve([]),
    vendorIds.length ? supabase.from("vendors").select("id, name").in("id", vendorIds) : Promise.resolve({ data: [] as { id: string; name: string }[] }),
    loadProcurementFiles(supabase, (quotes.data ?? []).map((q) => q.id)),
    po.data
      ? supabase
          .from("goods_receipts")
          .select("id, code, status, received_on, goods_receipt_items(po_item_id, received_qty, accepted_qty, rejected_qty, condition)")
          .eq("po_id", po.data.id)
          .neq("status", "cancelled")
          .order("created_at")
      : Promise.resolve({ data: [] }),
    po.data
      ? supabase.from("po_items").select("id, description, unit, requisition_item_id").eq("po_id", po.data.id)
      : Promise.resolve({ data: [] as { id: string; description: string; unit: string; requisition_item_id: string | null }[] }),
  ]);
  const vendorName = new Map((vendors.data ?? []).map((v) => [v.id, v.name]));
  const poLine = new Map((poLines.data ?? []).map((l) => [l.id, l]));
  // Accepted per requisition item, on signed receipts only.
  const accepted = new Map<string, number>();
  for (const g of receipts.data ?? []) {
    if (g.status !== "signed") continue;
    for (const l of g.goods_receipt_items ?? []) {
      const item = poLine.get(l.po_item_id)?.requisition_item_id;
      if (item) accepted.set(item, (accepted.get(item) ?? 0) + Number(l.accepted_qty));
    }
  }
  const itemById = new Map((items.data ?? []).map((i) => [i.id, i]));
  const names = await loadPeopleNames(supabase, [
    r.requester_id,
    ...(steps.data ?? []).map((s) => s.decided_by),
    ...(issues.data ?? []).map((i) => i.issued_by),
    ...(events.data ?? []).map((e) => e.actor_id),
  ]);
  const list = steps.data ?? [];
  const myApprovalId = waiting.get(r.id) ?? null;
  return {
    id: r.id,
    code: r.code,
    title: r.title,
    status: r.status,
    kind: r.kind === "service" ? "service" : "goods",
      urgent: r.urgent,
    departmentId: r.department_id,
    departmentName: dept.data?.name ?? "—",
    requesterId: r.requester_id,
    requesterName: (r.requester_id && names.get(r.requester_id)) || "Someone who has left",
    estimatedTotal: Number(r.estimated_total),
    itemCount: (items.data ?? []).length,
    neededBy: r.needed_by,
    createdAt: r.created_at,
    submittedAt: r.submitted_at,
    closedAt: r.closed_at,
    currentStep: list.find((s) => s.status === "pending")?.label ?? null,
    myApprovalId,
    myStage: myApprovalId ? ((list.find((s) => s.id === myApprovalId)?.stage as ApprovalStage | undefined) ?? null) : null,
    liveQuotes: (quotes.data ?? []).filter((q) => q.status === "received").length,
    askedMore: r.status === "need_approved" && askedForMore(r.round, list, quotes.data ?? []),
    hasPo: po.data !== null,
    poStatus: (po.data?.status as PoStatus | undefined) ?? null,
    waitingSince: list.find((s) => s.status === "pending")?.pending_since ?? latest(list.map((s) => s.decided_at)) ?? r.submitted_at ?? r.created_at,
    justification: r.justification,
    closedReason: r.closed_reason,
    round: r.round,
    urgentBasis: (r.urgent_basis as UrgentBasis | null) ?? null,
    urgentImpact: r.urgent_impact,
    chosenQuotationId: r.chosen_quotation_id,
    chosenReason: r.chosen_reason,
    chosenAt: r.chosen_at,
    minQuotes: r.urgent ? 1 : (settings.data?.min_quotes ?? 2),
    purchaseOrder: po.data
      ? {
          id: po.data.id,
          code: po.data.code,
          status: po.data.status,
          deliverBy: po.data.deliver_by,
          acknowledgedOn: po.data.acknowledged_on,
          expectedOn: po.data.expected_on,
          latestUpdate: lastUpdate.data ? { kind: lastUpdate.data.kind, at: lastUpdate.data.at, note: lastUpdate.data.note } : null,
        }
      : null,
    receipts: (receipts.data ?? []).map((g) => ({
      id: g.id,
      code: g.code,
      status: g.status as "draft" | "signed",
      receivedOn: g.received_on,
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
    issues: (issues.data ?? []).map((i) => ({
      id: i.id,
      code: i.code,
      issuedAt: i.issued_at,
      issuedByName: i.issued_by ? (names.get(i.issued_by) ?? "Someone who has left") : null,
      note: i.note,
      lines: (i.requisition_issue_items ?? []).map((l) => ({
        description: itemById.get(l.requisition_item_id)?.description ?? "—",
        unit: itemById.get(l.requisition_item_id)?.unit ?? "",
        quantity: Number(l.quantity),
      })),
    })),
    spendSteps: (spend.data ?? []).map((s) => ({
      label: s.label,
      amountFrom: s.amount_from === null ? null : Number(s.amount_from),
      amountTo: s.amount_to === null ? null : Number(s.amount_to),
    })),
    events: (events.data ?? []).map((e) => ({
      id: e.id,
      at: e.at,
      kind: e.kind,
      summary: e.summary,
      amount: e.amount === null ? null : Number(e.amount),
      actorName: e.actor_id ? (names.get(e.actor_id) ?? "Someone who has left") : null,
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
        vendorRating: ratings[q.vendor_id] ?? null,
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
      spareId: i.spare_id,
      accepted: accepted.get(i.id) ?? 0,
      issued: Number(i.issued_qty),
      itemType: (i.item_type === "asset" || i.item_type === "service" ? i.item_type : "consumable") as ItemType,
      roomId: i.room_id,
      roomName: i.room_id ? (roomName.get(i.room_id) ?? null) : null,
    })),
    serviceChecks: (checks.data ?? []).map((c) => ({
      id: c.id,
      status: c.status as "waiting" | "done" | "not_satisfactory",
      askedAt: c.asked_at,
      remarks: c.remarks,
      rating: c.rating,
    })),
    servicePhotos: po.data ? (poFiles.get(po.data.id) ?? []).filter((f) => f.kind === "photo") : [],
    documents,
    toRegister: units,
    steps: list.map((s) => ({
      id: s.id,
      round: s.round,
      stage: s.stage as ApprovalStage,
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
