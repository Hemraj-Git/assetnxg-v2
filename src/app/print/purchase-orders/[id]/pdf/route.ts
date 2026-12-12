import type { NextRequest } from "next/server";
import { getOrgContext } from "@/lib/auth";
import { formatDate } from "@/lib/dates";
import { isId } from "@/lib/form-actions";
import { formatAmount } from "@/lib/money";
import { dueText, poPaymentTermsText } from "@/lib/payments";
import { loadSchedule } from "@/lib/payments-server";
import { buildPoPdf } from "@/lib/po-pdf";
import { CHECK_HEADING_LABEL, DELIVERY_METHOD_LABEL, PAYMENT_MODE_LABEL, PO_STATUS_LABEL, deskAccess } from "@/lib/procurement";
import { loadPurchaseOrder } from "@/lib/purchase-orders-server";
import { createClient } from "@/lib/supabase/server";

// A purchase order as a PDF, to email to the vendor (06 §B 5.7). For the
// procurement roles on the desk; RLS decides which purchase orders they see.
export async function GET(request: NextRequest, ctx: RouteContext<"/print/purchase-orders/[id]/pdf">) {
  const org = await getOrgContext();
  if (org.status === "signed-out") return Response.redirect(new URL("/sign-in", request.url), 307);
  if (org.status !== "ok" || !deskAccess(org.roles, org.modules).procurement) return new Response("Not found", { status: 404 });
  const { id } = await ctx.params;
  if (!isId(id)) return new Response("Not found", { status: 404 });

  const supabase = await createClient({ orgId: org.brand.id });
  const [po, settings, proc, schedule] = await Promise.all([
    loadPurchaseOrder(supabase, org.brand.id, id),
    supabase.from("organizations").select("currency").eq("id", org.brand.id).maybeSingle(),
    supabase.from("procurement_settings").select("org_address, invoice_to_address, gst_no, delivery_phone").eq("organization_id", org.brand.id).maybeSingle(),
    loadSchedule(supabase, org.brand.id, id),
  ]);
  if (!po) return new Response("Not found", { status: 404 });

  const bytes = await buildPoPdf({
    org: { name: org.brand.name, currency: settings.data?.currency ?? "INR", address: proc.data?.org_address ?? null, gstNo: proc.data?.gst_no ?? null },
    kind: po.kind,
    code: po.code,
    date: formatDate(po.issuedAt ?? po.createdAt, org.timeZone),
    status: PO_STATUS_LABEL[po.status],
    requisitionCode: po.requisitionCode,
    quotationCode: po.quotationCode,
    department: po.departmentName,
    vendor: po.vendor,
    deliverTo: po.deliveryAddress,
    deliveryPhone: proc.data?.delivery_phone ?? null,
    invoiceTo: proc.data?.invoice_to_address ?? null,
    deliveryMethod: po.deliveryMethod ? DELIVERY_METHOD_LABEL[po.deliveryMethod] : null,
    deliverBy: po.expectedOn ? formatDate(po.expectedOn) : po.deliverBy ? formatDate(po.deliverBy) : null,
    lines: po.lines.map((l) => ({
      lineNo: l.lineNo,
      productId: l.productId,
      description: l.description,
      specs: l.specs,
      quantity: String(l.quantity),
      unit: l.unit,
      unitPrice: formatAmount(l.unitPrice, org.locale),
      taxPercent: String(l.taxPercent),
      lineTotal: formatAmount(l.lineTotal, org.locale),
      gstAmount: formatAmount(Math.round(l.lineTotal * l.taxPercent) / 100, org.locale),
      netPrice: formatAmount(Math.round(l.lineTotal * (100 + l.taxPercent)) / 100, org.locale),
    })),
    subtotal: formatAmount(po.subtotal, org.locale),
    tax: formatAmount(po.tax, org.locale),
    total: formatAmount(po.total, org.locale),
    checklist: (["delivery", "service", "invoice"] as const)
      .map((h) => ({ heading: CHECK_HEADING_LABEL[h], items: po.checklist.filter((c) => c.heading === h).map((c) => c.label) }))
      .filter((g) => g.items.length),
    paymentMode: po.paymentMode ? PAYMENT_MODE_LABEL[po.paymentMode] : null,
    deliveryTerms: po.deliveryTerms,
    // Written from the schedule (owner, 10-12-2026), as on the screen.
    paymentTerms: poPaymentTermsText({ ...po, schedule, service: po.kind === "service" }),
    schedule: schedule.map((s) => ({ label: s.label, percent: String(s.percent), amount: formatAmount(s.amount, org.locale), due: dueText(s, po.kind === "service") })),
    terms: po.terms,
    notes: po.notes,
    issuedBy: po.issuedByName,
  });

  const name = `${po.code.replace(/[^A-Za-z0-9-]/g, "_")}.pdf`;
  return new Response(new Blob([bytes as BlobPart], { type: "application/pdf" }), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
