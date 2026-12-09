import "server-only";

import { BANK_COLUMNS, bankFromRow, bankText } from "@/lib/bank-details";
import { loadPeopleNames } from "@/lib/people-names";
import { readChecklist, type ApprovalStatus, type PoStatus, type RequisitionStatus, type DeliveryMethod, type PaymentMode, type PoCheck } from "@/lib/procurement";
import type { ProcurementFileKind } from "@/lib/procurement-files";
import type { createClient } from "@/lib/supabase/server";

export type ProcurementFile = { id: string; kind: ProcurementFileKind; path: string; name: string; size: number; createdAt: string };

export type Receipt = {
  id: string;
  code: string;
  status: "draft" | "signed" | "cancelled";
  receivedOn: string;
  deliveryNoteNo: string | null;
  notes: string | null;
  signedOff: { at: string; by: string | null } | null;
  cancelledReason: string | null;
  files: ProcurementFile[];
  lines: {
    /** The receipt line (for adding it to the inventory). */
    id: string;
    poItemId: string;
    received: number;
    accepted: number;
    rejected: number;
    condition: string | null;
    isEquipment: boolean;
    warrantyUntil: string | null;
    assetCount: number;
    /** The inventory item it went into, once added. */
    spareId: string | null;
    /** Added to the inventory (owner, 27-11-2026): when and by whom. */
    stocked: { at: string; by: string | null } | null;
  }[];
};

/** Files on these records (not removed), oldest first, per record id. RLS
 *  shows them to the procurement roles only. */
export async function loadProcurementFiles(supabase: Awaited<ReturnType<typeof createClient>>, ids: readonly string[]): Promise<Map<string, ProcurementFile[]>> {
  const out = new Map<string, ProcurementFile[]>();
  if (ids.length === 0) return out;
  const { data } = await supabase
    .from("procurement_files")
    .select("id, entity_id, kind, path, file_name, size_bytes, created_at")
    .in("entity_id", [...ids])
    .is("removed_at", null)
    .order("created_at");
  for (const f of data ?? []) {
    const list = out.get(f.entity_id) ?? [];
    list.push({ id: f.id, kind: f.kind as ProcurementFileKind, path: f.path, name: f.file_name, size: f.size_bytes, createdAt: f.created_at });
    out.set(f.entity_id, list);
  }
  return out;
}

// Purchase orders as the desk and the PDF show them. RLS decides which a
// person sees (the people who can see the requisition).

type Supabase = Awaited<ReturnType<typeof createClient>>;

export type PoRow = {
  id: string;
  code: string;
  status: PoStatus;
  vendorName: string;
  requisitionId: string;
  requisitionCode: string;
  title: string;
  /** Goods or a service. */
  kind: "goods" | "service";
  total: number;
  deliverBy: string | null;
  issuedAt: string | null;
  createdAt: string;
  /** Accounts' approval waiting for me. */
  myApprovalId: string | null;
};

export type PoLine = {
  id: string;
  lineNo: number;
  description: string;
  specs: string | null;
  quantity: number;
  unit: string;
  unitPrice: number;
  taxPercent: number;
  lineTotal: number;
  receivedQuantity: number;
  /** The requisition line, and its store item once known. */
  requisitionItemId: string | null;
  spareId: string | null;
  /** Asset (registered by the requester when issued), consumable or service. */
  itemType: "asset" | "consumable" | "service";
  /** The inventory item's code (INV-…), once known: the PO's "Product ID". */
  productId: string | null;
};

export type PoApproval = {
  id: string;
  round: number;
  label: string;
  status: ApprovalStatus;
  routeNote: string | null;
  decidedByName: string | null;
  decidedAt: string | null;
  remarks: string | null;
};

/** Per requisition line: what is in the inventory from its deliveries
 *  (can be issued), what is received but not yet added, and what is issued.
 *  Equipment becomes an asset in a room when it is issued (owner). */
export type IssueLine = {
  requisitionItemId: string;
  description: string;
  unit: string;
  spareId: string | null;
  stocked: number;
  awaitingInventory: number;
  issued: number;
  isEquipment: boolean;
};

/** The requester's check of a finished service (owner, 28-11-2026). */
export type ServiceCheck = {
  id: string;
  status: "waiting" | "done" | "not_satisfactory";
  askedAt: string;
  answeredAt: string | null;
  answeredByName: string | null;
  remarks: string | null;
  rating: number | null;
};

export type PoDetail = PoRow & {
  /** Newest first. */
  serviceChecks: ServiceCheck[];
  /** What the vendor said, oldest first (owner, 28-11-2026). */
  vendorUpdates: { id: string; at: string; kind: string; note: string | null; newDate: string | null; ref: string | null; byName: string | null }[];
  /** The latest date the vendor gave, if any. */
  expectedOn: string | null;
  vendor: {
    name: string;
    contactPerson: string | null;
    phone: string | null;
    email: string | null;
    address: string | null;
    gstin: string | null;
    altPhone: string | null;
    bankDetails: string | null;
  };
  /** Delivery and payment terms, payment mode, delivery method and the
   *  checklist (the SoMS PO, owner 28-11-2026). */
  deliveryTerms: string | null;
  /** The text kept on the PO (older POs); the terms shown are written from
   *  the schedule (poPaymentTermsText, owner 10-12-2026). */
  paymentTerms: string | null;
  /** Anything about payment beyond the schedule. */
  paymentNotes: string | null;
  /** What the vendor said in the quotation (payment, warranty, delivery). */
  quotationTerms: string | null;
  paymentMode: PaymentMode | null;
  deliveryMethod: DeliveryMethod | null;
  checklist: PoCheck[];
  departmentName: string;
  requesterName: string;
  requesterId: string | null;
  vendorId: string;
  requisitionStatus: RequisitionStatus | null;
  quotationCode: string;
  deliveryAddress: string | null;
  terms: string | null;
  notes: string | null;
  subtotal: number;
  tax: number;
  issuedByName: string | null;
  sentTo: string | null;
  acknowledgedOn: string | null;
  acknowledgementRef: string | null;
  cancelledReason: string | null;
  lines: PoLine[];
  files: ProcurementFile[];
  receipts: Receipt[];
  /** Accounts' approval (the "po" stage), newest round first. */
  approvals: PoApproval[];
  issueLines: IssueLine[];
  issues: {
    id: string;
    code: string;
    issuedAt: string;
    issuedByName: string | null;
    /** assetCodes: the assets equipment became (AST-…). */
    lines: { description: string; unit: string; quantity: number; assetCodes: string[] }[];
  }[];
};

const COLUMNS =
  "id, code, status, vendor_id, requisition_id, quotation_id, total, subtotal, tax, deliver_by, expected_on, delivery_terms, payment_terms, payment_notes, payment_mode, delivery_method, checklist, delivery_address, terms, notes, issued_at, issued_by, sent_to, acknowledged_on, acknowledgement_ref, cancelled_reason, created_at";
/** The same without payment_notes, for a database where the 10-12-2026
 *  migration hasn't run yet: the PO pages still open (without the notes). */
const COLUMNS_BEFORE_NOTES =
  "id, code, status, vendor_id, requisition_id, quotation_id, total, subtotal, tax, deliver_by, expected_on, delivery_terms, payment_terms, payment_mode, delivery_method, checklist, delivery_address, terms, notes, issued_at, issued_by, sent_to, acknowledged_on, acknowledgement_ref, cancelled_reason, created_at";
const noNotesColumn = (e: { message: string } | null) => Boolean(e && /payment_notes/.test(e.message));

async function myPoApprovals(supabase: Supabase, orgId: string): Promise<Map<string, string>> {
  const { data, error } = await supabase.rpc("my_pending_approvals", { p_org: orgId });
  if (error) throw new Error(`Could not load your approvals: ${error.message}`);
  return new Map((data ?? []).filter((a) => a.entity_table === "purchase_orders").map((a) => [a.entity_id, a.approval_id]));
}

export async function loadPurchaseOrders(supabase: Supabase, orgId: string): Promise<PoRow[]> {
  const [first, waiting] = await Promise.all([
    supabase.from("purchase_orders").select(COLUMNS).eq("organization_id", orgId).order("created_at", { ascending: false }).limit(2000),
    myPoApprovals(supabase, orgId),
  ]);
  const { data, error } = noNotesColumn(first.error)
    ? await supabase.from("purchase_orders").select(COLUMNS_BEFORE_NOTES).eq("organization_id", orgId).order("created_at", { ascending: false }).limit(2000)
    : first;
  if (error) throw new Error(`Could not load purchase orders: ${error.message}`);
  const rows = data ?? [];
  const [vendors, reqs] = await Promise.all([
    rows.length ? supabase.from("vendors").select("id, name").in("id", [...new Set(rows.map((r) => r.vendor_id))]) : Promise.resolve({ data: [] }),
    rows.length ? supabase.from("requisitions").select("id, code, title, kind").in("id", [...new Set(rows.map((r) => r.requisition_id))]) : Promise.resolve({ data: [] }),
  ]);
  const vendor = new Map((vendors.data ?? []).map((v) => [v.id, v.name]));
  const req = new Map((reqs.data ?? []).map((r) => [r.id, r]));
  return rows.map((p) => ({
    id: p.id,
    code: p.code,
    status: p.status,
    vendorName: vendor.get(p.vendor_id) ?? "A vendor",
    requisitionId: p.requisition_id,
    requisitionCode: req.get(p.requisition_id)?.code ?? "",
    title: req.get(p.requisition_id)?.title ?? "",
    kind: req.get(p.requisition_id)?.kind === "service" ? ("service" as const) : ("goods" as const),
    total: Number(p.total),
    deliverBy: p.deliver_by,
    issuedAt: p.issued_at,
    createdAt: p.created_at,
    myApprovalId: waiting.get(p.id) ?? null,
  }));
}

export async function loadPurchaseOrder(supabase: Supabase, orgId: string, id: string): Promise<PoDetail | null> {
  const first = await supabase.from("purchase_orders").select(COLUMNS).eq("organization_id", orgId).eq("id", id).maybeSingle();
  const { data: p, error } = noNotesColumn(first.error)
    ? await supabase.from("purchase_orders").select(COLUMNS_BEFORE_NOTES).eq("organization_id", orgId).eq("id", id).maybeSingle()
    : first;
  if (error) throw new Error(`Could not load the purchase order: ${error.message}`);
  if (!p) return null;
  const [lines, vendor, req, quote, receipts, approvals, waiting, reqItems, issues] = await Promise.all([
    supabase
      .from("po_items")
      .select("id, line_no, description, specs, quantity, unit, unit_price, tax_percent, line_total, received_quantity, requisition_item_id")
      .eq("po_id", id)
      .order("line_no"),
    supabase.from("vendors").select("name, contact_person, phone, email, address, gstin, alt_phone").eq("id", p.vendor_id).maybeSingle(),
    supabase.from("requisitions").select("code, title, status, department_id, requester_id, kind").eq("id", p.requisition_id).maybeSingle(),
    supabase.from("quotations").select("code, terms").eq("id", p.quotation_id).maybeSingle(),
    supabase
      .from("goods_receipts")
      .select(
        "id, code, status, received_on, delivery_note_no, notes, signed_off_at, signed_off_by, cancelled_reason, created_at, goods_receipt_items(id, po_item_id, received_qty, accepted_qty, rejected_qty, condition, is_equipment, warranty_until, asset_ids, spare_id, stocked_at, stocked_by)",
      )
      .eq("po_id", id)
      .order("created_at"),
    supabase
      .from("approvals")
      .select("id, round, label, status, route_note, decided_by, decided_at, remarks")
      .eq("entity_table", "purchase_orders")
      .eq("entity_id", id)
      .order("round", { ascending: false })
      .order("position"),
    myPoApprovals(supabase, orgId),
    supabase.from("requisition_items").select("id, line_no, description, unit, spare_id, issued_qty, item_type").eq("requisition_id", p.requisition_id).order("line_no"),
    supabase
      .from("requisition_issues")
      .select("id, code, issued_at, issued_by, requisition_issue_items(requisition_item_id, quantity, asset_ids)")
      .eq("requisition_id", p.requisition_id)
      .order("issued_at"),
  ]);
  const failed = lines.error ?? receipts.error ?? approvals.error ?? reqItems.error ?? issues.error;
  if (failed) throw new Error(`Could not load the purchase order: ${failed.message}`);
  const receiptRows = receipts.data ?? [];
  // Bank details are read only by the payment roles and Admins (owner, 01-12-2026).
  const bank = await supabase.from("vendor_bank_details").select(BANK_COLUMNS).eq("vendor_id", p.vendor_id).maybeSingle();
  const updates = await supabase.from("po_vendor_updates").select("id, at, kind, note, new_date, ref, created_by").eq("po_id", id).order("at");
  const checks = await supabase
    .from("service_checks")
    .select("id, status, asked_at, answered_at, answered_by, remarks, rating")
    .eq("po_id", id)
    .order("asked_at", { ascending: false });
  const assetIds = [...new Set((issues.data ?? []).flatMap((i) => (i.requisition_issue_items ?? []).flatMap((l) => l.asset_ids)))];
  const [dept, names, files, assets] = await Promise.all([
    req.data ? supabase.from("departments").select("name").eq("id", req.data.department_id).maybeSingle() : Promise.resolve({ data: null }),
    loadPeopleNames(supabase, [
      req.data?.requester_id ?? null,
      p.issued_by,
      ...receiptRows.map((g) => g.signed_off_by),
      ...receiptRows.flatMap((g) => (g.goods_receipt_items ?? []).map((l) => l.stocked_by)),
      ...(approvals.data ?? []).map((a) => a.decided_by),
      ...(issues.data ?? []).map((i) => i.issued_by),
      ...(checks.data ?? []).map((c) => c.answered_by),
      ...(updates.data ?? []).map((u) => u.created_by),
    ]),
    loadProcurementFiles(supabase, [id, ...receiptRows.map((g) => g.id)]),
    assetIds.length ? supabase.from("assets").select("id, code").in("id", assetIds) : Promise.resolve({ data: [] as { id: string; code: string }[] }),
  ]);
  const assetCode = new Map((assets.data ?? []).map((a) => [a.id, a.code]));
  const spareIds = [...new Set((reqItems.data ?? []).flatMap((i) => (i.spare_id ? [i.spare_id] : [])))];
  const spareCode = new Map(
    (spareIds.length ? ((await supabase.from("spares").select("id, code").in("id", spareIds)).data ?? []) : []).map((x) => [x.id, x.code]),
  );
  const person = (u: string | null) => (u ? (names.get(u) ?? "Someone who has left") : null);

  // Per requisition line, on received deliveries: in the inventory, or
  // still to be added.
  const reqItemOf = new Map((lines.data ?? []).map((l) => [l.id, l.requisition_item_id]));
  const stocked = new Map<string, number>();
  const awaiting = new Map<string, number>();
  const equipment = new Set<string>();
  for (const g of receiptRows) {
    if (g.status !== "signed") continue;
    for (const l of g.goods_receipt_items ?? []) {
      const item = reqItemOf.get(l.po_item_id);
      if (!item) continue;
      if (l.is_equipment && Number(l.accepted_qty) > 0) equipment.add(item);
      const into = l.stocked_at ? stocked : awaiting;
      into.set(item, (into.get(item) ?? 0) + Number(l.accepted_qty));
    }
  }
  const itemById = new Map((reqItems.data ?? []).map((i) => [i.id, i]));

  return {
    id: p.id,
    code: p.code,
    status: p.status,
    vendorName: vendor.data?.name ?? "A vendor",
    requisitionId: p.requisition_id,
    requisitionCode: req.data?.code ?? "",
    title: req.data?.title ?? "",
    total: Number(p.total),
    deliverBy: p.deliver_by,
    issuedAt: p.issued_at,
    createdAt: p.created_at,
    myApprovalId: waiting.get(p.id) ?? null,
    kind: req.data?.kind === "service" ? "service" : "goods",
    vendorUpdates: (updates.data ?? []).map((u) => ({
      id: u.id,
      at: u.at,
      kind: u.kind,
      note: u.note,
      newDate: u.new_date,
      ref: u.ref,
      byName: person(u.created_by),
    })),
    expectedOn: p.expected_on,
    serviceChecks: (checks.data ?? []).map((c) => ({
      id: c.id,
      status: c.status as ServiceCheck["status"],
      askedAt: c.asked_at,
      answeredAt: c.answered_at,
      answeredByName: person(c.answered_by),
      remarks: c.remarks,
      rating: c.rating,
    })),
    vendor: {
      name: vendor.data?.name ?? "A vendor",
      contactPerson: vendor.data?.contact_person ?? null,
      phone: vendor.data?.phone ?? null,
      email: vendor.data?.email ?? null,
      address: vendor.data?.address ?? null,
      gstin: vendor.data?.gstin ?? null,
      altPhone: vendor.data?.alt_phone ?? null,
      bankDetails: bankText(bankFromRow(bank.data ?? null), "; "),
    },
    deliveryTerms: p.delivery_terms,
    paymentTerms: p.payment_terms,
    paymentNotes: "payment_notes" in p ? ((p.payment_notes as string | null) ?? null) : null,
    quotationTerms: quote.data?.terms ?? null,
    paymentMode: (p.payment_mode as PaymentMode | null) ?? null,
    deliveryMethod: (p.delivery_method as DeliveryMethod | null) ?? null,
    checklist: readChecklist(p.checklist),
    departmentName: dept.data?.name ?? "—",
    requesterName: (req.data?.requester_id && names.get(req.data.requester_id)) || "Someone who has left",
    requesterId: req.data?.requester_id ?? null,
    vendorId: p.vendor_id,
    requisitionStatus: req.data?.status ?? null,
    quotationCode: quote.data?.code ?? "",
    deliveryAddress: p.delivery_address,
    terms: p.terms,
    notes: p.notes,
    subtotal: Number(p.subtotal),
    tax: Number(p.tax),
    issuedByName: person(p.issued_by),
    sentTo: p.sent_to,
    acknowledgedOn: p.acknowledged_on,
    acknowledgementRef: p.acknowledgement_ref,
    cancelledReason: p.cancelled_reason,
    files: files.get(id) ?? [],
    approvals: (approvals.data ?? []).map((a) => ({
      id: a.id,
      round: a.round,
      label: a.label,
      status: a.status as ApprovalStatus,
      routeNote: a.route_note,
      decidedByName: person(a.decided_by),
      decidedAt: a.decided_at,
      remarks: a.remarks,
    })),
    receipts: receiptRows.map((g) => ({
      id: g.id,
      code: g.code,
      status: g.status as Receipt["status"],
      receivedOn: g.received_on,
      deliveryNoteNo: g.delivery_note_no,
      notes: g.notes,
      signedOff: g.signed_off_at ? { at: g.signed_off_at, by: person(g.signed_off_by) } : null,
      cancelledReason: g.cancelled_reason,
      files: files.get(g.id) ?? [],
      lines: (g.goods_receipt_items ?? []).map((l) => ({
        id: l.id,
        poItemId: l.po_item_id,
        received: Number(l.received_qty),
        accepted: Number(l.accepted_qty),
        rejected: Number(l.rejected_qty),
        condition: l.condition,
        isEquipment: l.is_equipment,
        warrantyUntil: l.warranty_until,
        assetCount: l.asset_ids.length,
        spareId: l.spare_id,
        stocked: l.stocked_at ? { at: l.stocked_at, by: person(l.stocked_by) } : null,
      })),
    })),
    lines: (lines.data ?? []).map((l) => ({
      id: l.id,
      lineNo: l.line_no,
      description: l.description,
      specs: l.specs,
      quantity: Number(l.quantity),
      unit: l.unit,
      unitPrice: Number(l.unit_price),
      taxPercent: Number(l.tax_percent),
      lineTotal: Number(l.line_total),
      receivedQuantity: Number(l.received_quantity),
      requisitionItemId: l.requisition_item_id,
      spareId: l.requisition_item_id ? (itemById.get(l.requisition_item_id)?.spare_id ?? null) : null,
      itemType: ((l.requisition_item_id ? itemById.get(l.requisition_item_id)?.item_type : null) ?? "consumable") as PoLine["itemType"],
      productId: (() => {
        const sp = l.requisition_item_id ? itemById.get(l.requisition_item_id)?.spare_id : null;
        return sp ? (spareCode.get(sp) ?? null) : null;
      })(),
    })),
    issueLines: (reqItems.data ?? []).map((i) => ({
      requisitionItemId: i.id,
      description: i.description,
      unit: i.unit,
      spareId: i.spare_id,
      stocked: stocked.get(i.id) ?? 0,
      awaitingInventory: awaiting.get(i.id) ?? 0,
      issued: Number(i.issued_qty),
      isEquipment: equipment.has(i.id),
    })),
    issues: (issues.data ?? []).map((i) => ({
      id: i.id,
      code: i.code,
      issuedAt: i.issued_at,
      issuedByName: person(i.issued_by),
      lines: (i.requisition_issue_items ?? []).map((l) => ({
        description: itemById.get(l.requisition_item_id)?.description ?? "—",
        unit: itemById.get(l.requisition_item_id)?.unit ?? "",
        quantity: Number(l.quantity),
        assetCodes: l.asset_ids.map((a) => assetCode.get(a) ?? "").filter(Boolean),
      })),
    })),
  };
}
