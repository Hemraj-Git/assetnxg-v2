"use client";

import { PageHeader } from "@/components/shell/page-header";
import { PageSkeleton } from "@/components/shell/page-skeleton";
import { ErrorFallback } from "@/components/ui/error-fallback";
import { useListData } from "@/lib/query/use-list-data";
import { applyTableParams, formatCount, pageContaining, parseTableParams } from "@/lib/table-params";
import { useUrlQuery } from "@/lib/use-url-query";
import { WORK_KIND_LABEL, type WorkKind } from "@/lib/work-orders";
import { NotScheduledBanner } from "./not-scheduled-banner";
import { WORK_ORDERS_TABLE, applyWorkFilters, parseWorkFilters, viewCounts, workSearchText, workSortValue } from "./work-orders-table";
import { WorkOrdersView } from "./work-orders-view";
import { workQuery } from "./work-query";

/** A work orders list (02 "Work orders"), kept in the browser (TanStack
 *  Query): views, filters, search, sort and pages ask the server nothing. */
export function WorkOrdersList({
  orgId,
  kind,
  kinds,
  timeZone,
  renderedAt,
}: {
  orgId: string;
  kind: WorkKind | null;
  kinds: WorkKind[];
  timeZone: string;
  renderedAt: number;
}) {
  const { data, error, refetch } = useListData(workQuery(orgId, kind), renderedAt);
  const query = useUrlQuery();
  if (error && !data) return <ErrorFallback error={error} retry={() => void refetch()} />;
  if (!data) return <PageSkeleton />;

  const { rows: all, people, today } = data;
  const filters = parseWorkFilters(query, new Set(people.map((p) => p.id)));
  let params = parseTableParams(query, WORK_ORDERS_TABLE);
  const filtered = applyWorkFilters(all, filters, today);
  const fns = { searchText: workSearchText, sortValue: workSortValue };
  // ?open=<id> (a notification or a request) lands on the page that holds it.
  const wanted = typeof query.open === "string" ? query.open : null;
  const page = wanted ? pageContaining(filtered, params, fns, (w) => w.id === wanted) : null;
  if (page) params = { ...params, page };
  const result = applyTableParams(filtered, params, fns);
  const counts = viewCounts(all, today);
  const openId = wanted && result.rows.some((w) => w.id === wanted) ? wanted : null;
  const title = kind ? `${WORK_KIND_LABEL[kind]} work` : "Work orders";

  return (
    <>
      <PageHeader
        title={title}
        description={
          counts.all === 0
            ? kind === "housekeeping"
              ? "Cleaning jobs for rooms, with the fixed room checklist."
              : "Jobs for your technicians: breakdowns, planned maintenance and cleaning."
            : `${formatCount(counts.open)} open${counts.overdue ? `, ${formatCount(counts.overdue)} overdue` : ""}${counts.unassigned ? `, ${formatCount(counts.unassigned)} pending assignment` : ""}`
        }
      />
      {data.notScheduled.length > 0 && <NotScheduledBanner groups={data.notScheduled} today={today} />}
      <WorkOrdersView
        kind={kind}
        kinds={kinds}
        rows={result.rows}
        total={result.total}
        params={{ ...params, page: result.page }}
        filters={filters}
        counts={counts}
        refs={data.refs}
        people={people}
        today={today}
        timeZone={timeZone}
        openId={openId}
        create={query.create === "1"}
        repairs={data.repairs}
        sources={data.sources}
        inBrowser
      />
    </>
  );
}
