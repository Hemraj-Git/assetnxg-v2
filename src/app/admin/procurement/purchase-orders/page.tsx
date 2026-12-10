import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PageBody, PageHeader } from "@/components/shell/page-header";
import { requireProcurementDesk } from "@/lib/auth";
import { isId } from "@/lib/form-actions";
import { currencySymbol } from "@/lib/money";
import { PO_STATUS_LABEL, REQUEST_KIND_LABEL, isOpenPo } from "@/lib/procurement";
import { loadPurchaseOrders, type PoRow } from "@/lib/purchase-orders-server";
import { applyTableParams, formatCount, parseTableParams, type TableDefaults } from "@/lib/table-params";
import { PoView } from "./po-view";

export const metadata: Metadata = { title: "Purchase orders" };

const PO_TABLE: TableDefaults = { sortable: ["code", "vendor", "total", "status", "raised"], sort: "raised", dir: "desc" };

const searchText = (p: PoRow) => [p.code, p.vendorName, p.requisitionCode, p.title, PO_STATUS_LABEL[p.status], REQUEST_KIND_LABEL[p.kind]].join(" ");
const sortValue = (p: PoRow, c: string) =>
  c === "code" ? p.code : c === "vendor" ? p.vendorName : c === "total" ? p.total : c === "status" ? PO_STATUS_LABEL[p.status] : c === "raised" ? p.createdAt : null;

// Purchase orders: the list. Each order is shown and worked on in its
// purchase file (owner, 10-12-2026); older ?open= links lead there.
export default async function PurchaseOrdersPage({ searchParams }: PageProps<"/admin/procurement/purchase-orders">) {
  const { ctx, supabase } = await requireProcurementDesk();
  const query = await searchParams;
  const wanted = typeof query.open === "string" && isId(query.open) ? query.open : null;
  if (wanted) redirect(`/admin/procurement/${wanted}`);
  const [all, org] = await Promise.all([
    loadPurchaseOrders(supabase, ctx.brand.id),
    supabase.from("organizations").select("currency").eq("id", ctx.brand.id).maybeSingle(),
  ]);
  const view = query.view === "all" ? "all" : "open";
  const filtered = view === "all" ? all : all.filter((p) => isOpenPo(p.status));
  const params = parseTableParams(query, PO_TABLE);
  const result = applyTableParams(filtered, params, { searchText, sortValue });
  const openCount = all.filter((p) => isOpenPo(p.status)).length;
  return (
    <PageBody>
      <PageHeader title="Purchase orders" description={`${formatCount(openCount)} going ahead · ${formatCount(all.length)} in all`} />
      <PoView
        rows={result.rows}
        total={result.total}
        params={{ ...params, page: result.page }}
        view={view}
        counts={{ open: openCount, all: all.length }}
        currency={currencySymbol(org.data?.currency ?? "INR")}
      />
    </PageBody>
  );
}
