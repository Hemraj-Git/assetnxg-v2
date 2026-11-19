import "server-only";

import { loadPeopleNames } from "@/lib/people-names";
import type { PoStatus } from "@/lib/procurement";
import type { createClient } from "@/lib/supabase/server";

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
  const [lines, vendor, req, quote] = await Promise.all([
    supabase
      .from("po_items")
      .select("id, line_no, description, specs, quantity, unit, unit_price, tax_percent, line_total, received_quantity")
      .eq("po_id", id)
      .order("line_no"),
    supabase.from("vendors").select("name, contact_person, phone, email, address").eq("id", p.vendor_id).maybeSingle(),
    supabase.from("requisitions").select("code, title, department_id, requester_id").eq("id", p.requisition_id).maybeSingle(),
    supabase.from("quotations").select("code").eq("id", p.quotation_id).maybeSingle(),
  ]);
  if (lines.error) throw new Error(`Could not load the purchase order: ${lines.error.message}`);
  const [dept, names] = await Promise.all([
    req.data ? supabase.from("departments").select("name").eq("id", req.data.department_id).maybeSingle() : Promise.resolve({ data: null }),
    loadPeopleNames(supabase, [req.data?.requester_id ?? null, p.issued_by]),
  ]);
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
