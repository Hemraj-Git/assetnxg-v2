import type { NextRequest } from "next/server";
import { getOrgContext } from "@/lib/auth";
import { formatDate } from "@/lib/dates";
import { isId } from "@/lib/form-actions";
import { formatAmount } from "@/lib/money";
import { buildPoPdf } from "@/lib/po-pdf";
import { PO_STATUS_LABEL, deskAccess } from "@/lib/procurement";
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
  const [po, settings] = await Promise.all([
    loadPurchaseOrder(supabase, org.brand.id, id),
    supabase.from("organizations").select("currency").eq("id", org.brand.id).maybeSingle(),
  ]);
  if (!po) return new Response("Not found", { status: 404 });

  const bytes = await buildPoPdf({
    org: { name: org.brand.name, currency: settings.data?.currency ?? "INR" },
    code: po.code,
    date: formatDate(po.issuedAt ?? po.createdAt, org.timeZone),
    status: PO_STATUS_LABEL[po.status],
    requisitionCode: po.requisitionCode,
    quotationCode: po.quotationCode,
    department: po.departmentName,
    vendor: po.vendor,
    deliverTo: po.deliveryAddress,
    deliverBy: po.deliverBy ? formatDate(po.deliverBy) : null,
    lines: po.lines.map((l) => ({
      lineNo: l.lineNo,
      description: l.description,
      specs: l.specs,
      quantity: String(l.quantity),
      unit: l.unit,
      unitPrice: formatAmount(l.unitPrice),
      taxPercent: String(l.taxPercent),
      lineTotal: formatAmount(l.lineTotal),
    })),
    subtotal: formatAmount(po.subtotal),
    tax: formatAmount(po.tax),
    total: formatAmount(po.total),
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
