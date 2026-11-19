import "server-only";

import { loadPeopleNames } from "@/lib/people-names";
import type { PoStatus } from "@/lib/procurement";
import type { ProcurementFileKind } from "@/lib/procurement-files";
import type { createClient } from "@/lib/supabase/server";

export type ProcurementFile = { id: string; kind: ProcurementFileKind; path: string; name: string; size: number; createdAt: string };

export type ReceiptCheck = { at: string; by: string | null; ok: boolean; remarks: string | null };

export type Receipt = {
  id: string;
  code: string;
  status: "draft" | "signed" | "cancelled";
  receivedOn: string;
  deliveryNoteNo: string | null;
  notes: string | null;
  requesterCheck: ReceiptCheck | null;
  securityCheck: ReceiptCheck | null;
  signedOff: { at: string; by: string | null } | null;
  cancelledReason: string | null;
  files: ProcurementFile[];
  lines: { poItemId: string; received: number; accepted: number; rejected: number; condition: string | null; isEquipment: boolean; warrantyUntil: string | null; assetCount: number }[];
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
  total: number;
  deliverBy: string | null;
  issuedAt: string | null;
  createdAt: string;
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
};

export type PoDetail = PoRow & {
  vendor: { name: string; contactPerson: string | null; phone: string | null; email: string | null; address: string | null };
  departmentName: string;
  requesterName: string;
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
};

const COLUMNS =
  "id, code, status, vendor_id, requisition_id, quotation_id, total, subtotal, tax, deliver_by, delivery_address, terms, notes, issued_at, issued_by, sent_to, acknowledged_on, acknowledgement_ref, cancelled_reason, created_at";

export async function loadPurchaseOrders(supabase: Supabase, orgId: string): Promise<PoRow[]> {
  const { data, error } = await supabase.from("purchase_orders").select(COLUMNS).eq("organization_id", orgId).order("created_at", { ascending: false }).limit(2000);
  if (error) throw new Error(`Could not load purchase orders: ${error.message}`);
  const rows = data ?? [];
  const [vendors, reqs] = await Promise.all([
    rows.length ? supabase.from("vendors").select("id, name").in("id", [...new Set(rows.map((r) => r.vendor_id))]) : Promise.resolve({ data: [] }),
    rows.length ? supabase.from("requisitions").select("id, code, title").in("id", [...new Set(rows.map((r) => r.requisition_id))]) : Promise.resolve({ data: [] }),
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
    total: Number(p.total),
    deliverBy: p.deliver_by,
    issuedAt: p.issued_at,
    createdAt: p.created_at,
  }));
}

export async function loadPurchaseOrder(supabase: Supabase, orgId: string, id: string): Promise<PoDetail | null> {
  const { data: p, error } = await supabase.from("purchase_orders").select(COLUMNS).eq("organization_id", orgId).eq("id", id).maybeSingle();
  if (error) throw new Error(`Could not load the purchase order: ${error.message}`);
  if (!p) return null;
  const [lines, vendor, req, quote, receipts] = await Promise.all([
    supabase
      .from("po_items")
      .select("id, line_no, description, specs, quantity, unit, unit_price, tax_percent, line_total, received_quantity")
      .eq("po_id", id)
      .order("line_no"),
    supabase.from("vendors").select("name, contact_person, phone, email, address").eq("id", p.vendor_id).maybeSingle(),
    supabase.from("requisitions").select("code, title, department_id, requester_id").eq("id", p.requisition_id).maybeSingle(),
    supabase.from("quotations").select("code").eq("id", p.quotation_id).maybeSingle(),
    supabase
      .from("goods_receipts")
      .select(
        "id, code, status, received_on, delivery_note_no, notes, requester_checked_at, requester_checked_by, requester_ok, requester_remarks, security_checked_at, security_checked_by, security_ok, security_remarks, signed_off_at, signed_off_by, cancelled_reason, created_at, goods_receipt_items(po_item_id, received_qty, accepted_qty, rejected_qty, condition, is_equipment, warranty_until, asset_ids)",
      )
      .eq("po_id", id)
      .order("created_at"),
  ]);
  if (lines.error ?? receipts.error) throw new Error(`Could not load the purchase order: ${(lines.error ?? receipts.error)!.message}`);
  const receiptRows = receipts.data ?? [];
  const [dept, names, files] = await Promise.all([
    req.data ? supabase.from("departments").select("name").eq("id", req.data.department_id).maybeSingle() : Promise.resolve({ data: null }),
    loadPeopleNames(supabase, [
      req.data?.requester_id ?? null,
      p.issued_by,
      ...receiptRows.flatMap((g) => [g.requester_checked_by, g.security_checked_by, g.signed_off_by]),
    ]),
    loadProcurementFiles(supabase, [id, ...receiptRows.map((g) => g.id)]),
  ]);
  const person = (u: string | null) => (u ? (names.get(u) ?? "Someone who has left") : null);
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
    vendor: {
      name: vendor.data?.name ?? "A vendor",
      contactPerson: vendor.data?.contact_person ?? null,
      phone: vendor.data?.phone ?? null,
      email: vendor.data?.email ?? null,
      address: vendor.data?.address ?? null,
    },
    departmentName: dept.data?.name ?? "—",
    requesterName: (req.data?.requester_id && names.get(req.data.requester_id)) || "Someone who has left",
    quotationCode: quote.data?.code ?? "",
    deliveryAddress: p.delivery_address,
    terms: p.terms,
    notes: p.notes,
    subtotal: Number(p.subtotal),
    tax: Number(p.tax),
    issuedByName: p.issued_by ? (names.get(p.issued_by) ?? "Someone who has left") : null,
    sentTo: p.sent_to,
    acknowledgedOn: p.acknowledged_on,
    acknowledgementRef: p.acknowledgement_ref,
    cancelledReason: p.cancelled_reason,
    files: files.get(id) ?? [],
    receipts: receiptRows.map((g) => ({
      id: g.id,
      code: g.code,
      status: g.status as Receipt["status"],
      receivedOn: g.received_on,
      deliveryNoteNo: g.delivery_note_no,
      notes: g.notes,
      requesterCheck: g.requester_checked_at ? { at: g.requester_checked_at, by: person(g.requester_checked_by), ok: Boolean(g.requester_ok), remarks: g.requester_remarks } : null,
      securityCheck: g.security_checked_at ? { at: g.security_checked_at, by: person(g.security_checked_by), ok: Boolean(g.security_ok), remarks: g.security_remarks } : null,
      signedOff: g.signed_off_at ? { at: g.signed_off_at, by: person(g.signed_off_by) } : null,
      cancelledReason: g.cancelled_reason,
      files: files.get(g.id) ?? [],
      lines: (g.goods_receipt_items ?? []).map((l) => ({
        poItemId: l.po_item_id,
        received: Number(l.received_qty),
        accepted: Number(l.accepted_qty),
        rejected: Number(l.rejected_qty),
        condition: l.condition,
        isEquipment: l.is_equipment,
        warrantyUntil: l.warranty_until,
        assetCount: l.asset_ids.length,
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
    })),
  };
}
