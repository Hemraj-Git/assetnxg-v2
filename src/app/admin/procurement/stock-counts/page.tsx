import type { Metadata } from "next";
import { PageBody, PageHeader } from "@/components/shell/page-header";
import { requireStoreDesk } from "@/lib/auth";
import { todayIso } from "@/lib/dates";
import { isId } from "@/lib/form-actions";
import { monthLabel } from "@/lib/procurement";
import { loadStockCount, loadStockCounts } from "@/lib/store-server";
import { CountsView } from "./counts-view";

export const metadata: Metadata = { title: "Stock counts" };

// The monthly stock count (06 §B 5.9, FL8): the store counts what is on the
// shelves; each difference, with its reason, corrects the stock. Admins and
// the other procurement roles see them.
export default async function StockCountsPage({ searchParams }: PageProps<"/admin/procurement/stock-counts">) {
  const { ctx, supabase, isStore } = await requireStoreDesk();
  const query = await searchParams;
  const counts = await loadStockCounts(supabase, ctx.brand.id);
  const wanted = typeof query.open === "string" && isId(query.open) ? query.open : null;
  const open = wanted ? await loadStockCount(supabase, ctx.brand.id, wanted) : null;
  const thisMonth = `${todayIso(ctx.timeZone).slice(0, 7)}-01`;
  const current = counts.find((c) => c.month === thisMonth) ?? null;

  return (
    <PageBody>
      <PageHeader
        title="Stock counts"
        description={
          current?.status === "finished"
            ? `${monthLabel(thisMonth)}: done.`
            : current
              ? `${monthLabel(thisMonth)}: ${current.counted} of ${current.lines} counted.`
              : `${monthLabel(thisMonth)}: not started. Count the store once a month.`
        }
      />
      <CountsView counts={counts} open={open} timeZone={ctx.timeZone} isStore={isStore} canStart={isStore && !current} thisMonth={monthLabel(thisMonth)} />
    </PageBody>
  );
}
