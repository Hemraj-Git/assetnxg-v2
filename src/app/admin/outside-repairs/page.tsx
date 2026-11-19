import type { Metadata } from "next";
import { PageBody, PageHeader } from "@/components/shell/page-header";
import { requireAdminModule } from "@/lib/auth";
import { todayIso } from "@/lib/dates";
import { applyTableParams, formatCount, pageContaining, parseTableParams } from "@/lib/table-params";
import { loadRepairs, loadSendableJobs, loadVendors } from "./data";
import { REPAIRS_TABLE, inRepairView, parseRepairView, repairSearchText, repairSortValue, repairViewCounts, spentThisYear } from "./repairs-table";
import { RepairsView } from "./repairs-view";

export const metadata: Metadata = { title: "Outside repairs" };

// Outside repairs (02 "Outside repairs"; Outside repairs module): parts and
// assets at vendors' workshops, sent from a job; Record return; overdue.
export default async function OutsideRepairsPage({ searchParams }: PageProps<"/admin/outside-repairs">) {
  const { ctx, supabase } = await requireAdminModule("outside_repairs");
  const today = todayIso(ctx.timeZone);
  const [all, jobs, vendors] = await Promise.all([
    loadRepairs(supabase, ctx.brand.id),
    loadSendableJobs(supabase, ctx.brand.id),
    loadVendors(supabase, ctx.brand.id),
  ]);

  const query = await searchParams;
  const view = parseRepairView(query);
  let params = parseTableParams(query, REPAIRS_TABLE);
  const filtered = all.filter((r) => inRepairView(r, view, today));
  const fns = { searchText: repairSearchText, sortValue: (r: (typeof all)[number], c: string) => repairSortValue(r, c, today) };
  const wanted = typeof query.open === "string" ? query.open : null;
  const page = wanted ? pageContaining(filtered, params, fns, (r) => r.id === wanted) : null;
  if (page) params = { ...params, page };
  const result = applyTableParams(filtered, params, fns);
  const counts = repairViewCounts(all, today);
  const openId = wanted && result.rows.some((r) => r.id === wanted) ? wanted : null;

  return (
    <PageBody>
      <PageHeader
        title="Outside repairs"
        description={
          counts.all === 0
            ? "Parts and assets sent to vendors' workshops, from their job. The job stays open until they're back."
            : `${formatCount(counts.out)} out${counts.overdue ? `, ${formatCount(counts.overdue)} overdue` : ""}`
        }
      />
      <RepairsView
        rows={result.rows}
        total={result.total}
        params={{ ...params, page: result.page }}
        view={view}
        counts={counts}
        spent={spentThisYear(all, today)}
        jobs={jobs}
        vendors={vendors}
        today={today}
        openId={openId}
        create={query.create === "1"}
      />
    </PageBody>
  );
}
