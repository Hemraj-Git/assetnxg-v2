import type { Metadata } from "next";
import { PageBody, PageHeader } from "@/components/shell/page-header";
import { requireProcurementDesk } from "@/lib/auth";
import { formatDate, todayIso } from "@/lib/dates";
import { isId } from "@/lib/form-actions";
import { loadInvoices } from "@/lib/invoices-server";
import { currencySymbol } from "@/lib/money";
import { PO_STATUS_LABEL, isOpenPo } from "@/lib/procurement";
import { loadPurchaseOrder, loadPurchaseOrders, type PoRow } from "@/lib/purchase-orders-server";
import { applyTableParams, formatCount, pageContaining, parseTableParams, type TableDefaults } from "@/lib/table-params";
import { PoView } from "./po-view";

export const metadata: Metadata = { title: "Purchase orders" };

// Who records goods received (5.8; the database checks again).
const RECEIVERS = ["procurement_executive", "procurement_manager", "store_incharge", "security_supervisor"] as const;

const PO_TABLE: TableDefaults = { sortable: ["code", "vendor", "total", "status", "raised"], sort: "raised", dir: "desc" };

const searchText = (p: PoRow) => [p.code, p.vendorName, p.requisitionCode, p.title, PO_STATUS_LABEL[p.status]].join(" ");
const sortValue = (p: PoRow, c: string) =>
  c === "code" ? p.code : c === "vendor" ? p.vendorName : c === "total" ? p.total : c === "status" ? PO_STATUS_LABEL[p.status] : c === "raised" ? p.createdAt : null;

// Purchase orders (06 §B 5.7): raised from approved requisitions, issued to
// the vendor (the PDF), acknowledged, then received (next slice).
export default async function PurchaseOrdersPage({ searchParams }: PageProps<"/admin/procurement/purchase-orders">) {
  const { ctx, supabase } = await requireProcurementDesk();
  const query = await searchParams;
  const [all, org] = await Promise.all([
    loadPurchaseOrders(supabase, ctx.brand.id),
    supabase.from("organizations").select("currency").eq("id", ctx.brand.id).maybeSingle(),
  ]);
  const view = query.view === "all" ? "all" : "open";
  const filtered = view === "all" ? all : all.filter((p) => isOpenPo(p.status));
  const fns = { searchText, sortValue };
  let params = parseTableParams(query, PO_TABLE);
  const wanted = typeof query.open === "string" && isId(query.open) ? query.open : null;
  const page = wanted ? pageContaining(filtered, params, fns, (p) => p.id === wanted) : null;
  if (page) params = { ...params, page };
  const result = applyTableParams(filtered, params, fns);
  const [open, invoices] = wanted
    ? await Promise.all([loadPurchaseOrder(supabase, ctx.brand.id, wanted), loadInvoices(supabase, ctx.brand.id, { poId: wanted })])
    : [null, []];
  const openCount = all.filter((p) => isOpenPo(p.status)).length;

  return (
    <PageBody>
      <PageHeader
        title="Purchase orders"
        description={`${formatCount(openCount)} going ahead · ${formatCount(all.length)} in all. Raise one from an approved requisition.`}
      />
      <PoView
        rows={result.rows}
        total={result.total}
        params={{ ...params, page: result.page }}
        view={view}
        counts={{ open: openCount, all: all.length }}
        open={open}
        invoices={invoices}
        currency={currencySymbol(org.data?.currency ?? "INR")}
        timeZone={ctx.timeZone}
        canAct={ctx.roles.includes("procurement_executive") || ctx.roles.includes("procurement_manager")}
        today={formatDate(todayIso(ctx.timeZone))}
        receiptAccess={{
          canRecord: RECEIVERS.some((r) => ctx.roles.includes(r)),
          canSignOff: ctx.roles.includes("procurement_executive") || ctx.roles.includes("procurement_manager"),
          isSecurity: ctx.roles.includes("security_supervisor"),
        }}
      />
    </PageBody>
  );
}
