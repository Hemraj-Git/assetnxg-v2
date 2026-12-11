import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireProcurementDesk } from "@/lib/auth";
import { isId } from "@/lib/form-actions";
import { renderStamp } from "@/lib/render-stamp";
import { PoList } from "./po-list";

export const metadata: Metadata = { title: "Purchase orders" };

// Purchase orders: the list, kept in the browser (TanStack Query,
// /api/q/purchase-orders). Each order is shown and worked on in its purchase
// file (owner, 10-12-2026); older ?open= links lead there.
export default async function PurchaseOrdersPage({ searchParams }: PageProps<"/admin/procurement/purchase-orders">) {
  const { ctx } = await requireProcurementDesk();
  const query = await searchParams;
  const wanted = typeof query.open === "string" && isId(query.open) ? query.open : null;
  if (wanted) redirect(`/admin/procurement/${wanted}`);
  return <PoList orgId={ctx.brand.id} renderedAt={renderStamp()} />;
}
