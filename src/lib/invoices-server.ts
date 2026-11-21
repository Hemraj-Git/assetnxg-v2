import "server-only";

import { loadPeopleNames } from "@/lib/people-names";
import type { InvoiceStatus, PaymentMode } from "@/lib/procurement";
import type { createClient } from "@/lib/supabase/server";

// Vendor invoices and payments as the desk shows them (procurement roles;
// RLS shows them to nobody else).

type Supabase = Awaited<ReturnType<typeof createClient>>;

export type InvoiceRow = {
  id: string;
  code: string;
  status: InvoiceStatus;
  vendorName: string;
  vendorInvoiceNo: string;
  invoiceDate: string;
  poId: string;
  poCode: string;
  total: number;
  paid: number;
  createdAt: string;
};

export type InvoiceMatchLine = {
  poItemId: string;
  lineNo: number;
  description: string;
  unit: string;
  ordered: number;
  poPrice: number;
  poTax: number;
  accepted: number;
  billedBefore: number;
  quantity: number;
  unitPrice: number;
  taxPercent: number;
  lineTotal: number;
};

export type InvoiceDetail = InvoiceRow & {
  statedTotal: number;
  subtotal: number;
  tax: number;
  mismatches: string[];
  shortcomingNote: string | null;
  shortcomingSentOn: string | null;
  acceptedReason: string | null;
  acceptedByName: string | null;
  forwardedAt: string | null;
  forwardedByName: string | null;
  cancelledReason: string | null;
  lines: InvoiceMatchLine[];
  payments: { id: string; paidOn: string; mode: PaymentMode; reference: string | null; amount: number; recordedByName: string | null }[];
};

const COLUMNS =
  "id, code, status, po_id, vendor_invoice_no, invoice_date, stated_total, subtotal, tax, total, mismatches, shortcoming_note, shortcoming_sent_on, accepted_reason, accepted_by, forwarded_at, forwarded_by, cancelled_reason, created_at";

export async function loadInvoices(supabase: Supabase, orgId: string, opts: { poId?: string } = {}): Promise<InvoiceRow[]> {
  let q = supabase.from("invoices").select(COLUMNS).eq("organization_id", orgId).order("created_at", { ascending: false }).limit(2000);
  if (opts.poId) q = q.eq("po_id", opts.poId);
  const { data, error } = await q;
  if (error) throw new Error(`Could not load invoices: ${error.message}`);
  const rows = data ?? [];
  const ids = rows.map((r) => r.id);
  const poIds = [...new Set(rows.map((r) => r.po_id))];
  const [pos, pays] = await Promise.all([
    poIds.length ? supabase.from("purchase_orders").select("id, code, vendor_id").in("id", poIds) : Promise.resolve({ data: [] as { id: string; code: string; vendor_id: string }[] }),
    ids.length ? supabase.from("payments").select("invoice_id, amount").in("invoice_id", ids) : Promise.resolve({ data: [] as { invoice_id: string; amount: number }[] }),
  ]);
  const vendorIds = [...new Set((pos.data ?? []).map((p) => p.vendor_id))];
  const vendors = vendorIds.length ? await supabase.from("vendors").select("id, name").in("id", vendorIds) : { data: [] as { id: string; name: string }[] };
  const po = new Map((pos.data ?? []).map((p) => [p.id, p]));
  const vendor = new Map((vendors.data ?? []).map((v) => [v.id, v.name]));
  const paid = new Map<string, number>();
  for (const p of pays.data ?? []) paid.set(p.invoice_id, (paid.get(p.invoice_id) ?? 0) + Number(p.amount));
  return rows.map((r) => ({
    id: r.id,
    code: r.code,
    status: r.status as InvoiceStatus,
    vendorName: vendor.get(po.get(r.po_id)?.vendor_id ?? "") ?? "A vendor",
    vendorInvoiceNo: r.vendor_invoice_no,
    invoiceDate: r.invoice_date,
    poId: r.po_id,
    poCode: po.get(r.po_id)?.code ?? "",
    total: Number(r.total),
    paid: paid.get(r.id) ?? 0,
    createdAt: r.created_at,
  }));
}

/** Each PO line beside what was accepted (signed receipts), what other
 *  invoices already bill, and what this invoice bills (none for a new one).
 *  The same sums the database's match uses. */
export async function loadMatchLines(supabase: Supabase, poId: string, invoiceId: string | null): Promise<InvoiceMatchLine[]> {
  let others = supabase.from("invoices").select("id, invoice_items(po_item_id, quantity)").eq("po_id", poId).neq("status", "cancelled");
  if (invoiceId) others = others.neq("id", invoiceId);
  const [items, poLines, receipts, billedElsewhere] = await Promise.all([
    invoiceId
      ? supabase.from("invoice_items").select("po_item_id, quantity, unit_price, tax_percent, line_total").eq("invoice_id", invoiceId)
      : Promise.resolve({ data: [] as { po_item_id: string; quantity: number; unit_price: number; tax_percent: number; line_total: number }[] }),
    supabase.from("po_items").select("id, line_no, description, unit, quantity, unit_price, tax_percent").eq("po_id", poId).order("line_no"),
    supabase.from("goods_receipts").select("goods_receipt_items(po_item_id, accepted_qty)").eq("po_id", poId).eq("status", "signed"),
    others,
  ]);
  if (poLines.error) throw new Error(`Could not load the purchase order lines: ${poLines.error.message}`);
  const accepted = new Map<string, number>();
  for (const g of receipts.data ?? []) for (const l of g.goods_receipt_items ?? []) accepted.set(l.po_item_id, (accepted.get(l.po_item_id) ?? 0) + Number(l.accepted_qty));
  const billed = new Map<string, number>();
  for (const o of billedElsewhere.data ?? []) for (const l of o.invoice_items ?? []) billed.set(l.po_item_id, (billed.get(l.po_item_id) ?? 0) + Number(l.quantity));
  const mine = new Map((items.data ?? []).map((l) => [l.po_item_id, l]));
  return (poLines.data ?? []).map((p) => {
    const l = mine.get(p.id);
    return {
      poItemId: p.id,
      lineNo: p.line_no,
      description: p.description,
      unit: p.unit,
      ordered: Number(p.quantity),
      poPrice: Number(p.unit_price),
      poTax: Number(p.tax_percent),
      accepted: accepted.get(p.id) ?? 0,
      billedBefore: billed.get(p.id) ?? 0,
      quantity: Number(l?.quantity ?? 0),
      unitPrice: Number(l?.unit_price ?? p.unit_price),
      taxPercent: Number(l?.tax_percent ?? p.tax_percent),
      lineTotal: Number(l?.line_total ?? 0),
    };
  });
}

/** A purchase order that can take a new invoice, with its lines. */
export type InvoiceFormPo = { id: string; code: string; vendorName: string; lines: InvoiceMatchLine[] };

export async function loadInvoiceFormPo(supabase: Supabase, orgId: string, poId: string): Promise<InvoiceFormPo | null> {
  const { data: po } = await supabase.from("purchase_orders").select("id, code, status, vendor_id").eq("organization_id", orgId).eq("id", poId).maybeSingle();
  if (!po || !["issued", "acknowledged", "part_received", "received"].includes(po.status)) return null;
  const [vendor, lines] = await Promise.all([supabase.from("vendors").select("name").eq("id", po.vendor_id).maybeSingle(), loadMatchLines(supabase, po.id, null)]);
  return { id: po.id, code: po.code, vendorName: vendor.data?.name ?? "A vendor", lines };
}

export async function loadInvoice(supabase: Supabase, orgId: string, id: string): Promise<InvoiceDetail | null> {
  const rows = await loadInvoices(supabase, orgId);
  const row = rows.find((r) => r.id === id);
  if (!row) return null;
  const [inv, lines, pays] = await Promise.all([
    supabase.from("invoices").select(COLUMNS).eq("id", id).single(),
    loadMatchLines(supabase, row.poId, id),
    supabase.from("payments").select("id, paid_on, mode, reference, amount, recorded_by").eq("invoice_id", id).order("paid_on"),
  ]);
  if (inv.error) throw new Error(`Could not load the invoice: ${inv.error.message}`);
  const i = inv.data;
  const names = await loadPeopleNames(supabase, [i.accepted_by, i.forwarded_by, ...(pays.data ?? []).map((p) => p.recorded_by)]);
  const person = (u: string | null) => (u ? (names.get(u) ?? "Someone who has left") : null);
  return {
    ...row,
    statedTotal: Number(i.stated_total),
    subtotal: Number(i.subtotal),
    tax: Number(i.tax),
    mismatches: i.mismatches,
    shortcomingNote: i.shortcoming_note,
    shortcomingSentOn: i.shortcoming_sent_on,
    acceptedReason: i.accepted_reason,
    acceptedByName: person(i.accepted_by),
    forwardedAt: i.forwarded_at,
    forwardedByName: person(i.forwarded_by),
    cancelledReason: i.cancelled_reason,
    lines,
    payments: (pays.data ?? []).map((p) => ({
      id: p.id,
      paidOn: p.paid_on,
      mode: p.mode as PaymentMode,
      reference: p.reference,
      amount: Number(p.amount),
      recordedByName: person(p.recorded_by),
    })),
  };
}
