"use client";

import { PageHeader } from "@/components/shell/page-header";
import { PageSkeleton } from "@/components/shell/page-skeleton";
import { ErrorFallback } from "@/components/ui/error-fallback";
import { complianceText } from "@/lib/inspections";
import { useListData } from "@/lib/query/use-list-data";
import { applyTableParams, formatCount, pageContaining, parseTableParams } from "@/lib/table-params";
import { useUrlQuery } from "@/lib/use-url-query";
import { NotScheduledBanner } from "../work-orders/not-scheduled-banner";
import { inspectionsQuery } from "./inspections-query";
import {
  INSPECTIONS_TABLE,
  inInspectionView,
  inspectionSearchText,
  inspectionSortValue,
  inspectionViewCounts,
  parseInspectionView,
} from "./inspections-table";
import { InspectionsView } from "./inspections-view";

/** Inspections (02 "Inspections"), kept in the browser (TanStack Query):
 *  views, search, sort and pages ask the server nothing. */
export function InspectionsList({ orgId, timeZone, renderedAt }: { orgId: string; timeZone: string; renderedAt: number }) {
  const { data, error, refetch } = useListData(inspectionsQuery(orgId), renderedAt);
  const query = useUrlQuery();
  if (error && !data) return <ErrorFallback error={error} retry={() => void refetch()} />;
  if (!data) return <PageSkeleton />;

  const { rows: all, today } = data;
  const view = parseInspectionView(query);
  let params = parseTableParams(query, INSPECTIONS_TABLE);
  const filtered = all.filter((i) => inInspectionView(i, view, today));
  const fns = { searchText: inspectionSearchText, sortValue: inspectionSortValue };
  const wanted = typeof query.open === "string" ? query.open : null;
  const page = wanted ? pageContaining(filtered, params, fns, (i) => i.id === wanted) : null;
  if (page) params = { ...params, page };
  const result = applyTableParams(filtered, params, fns);
  const counts = inspectionViewCounts(all, today);
  const openId = wanted && result.rows.some((i) => i.id === wanted) ? wanted : null;
  const compliance = complianceText(all.filter((i) => i.status === "completed").map((i) => i.result));

  return (
    <>
      <PageHeader
        title="Inspections"
        description={
          counts.all === 0
            ? "Statutory and quality checks, Pass or Fail per checkpoint. A failed inspection makes a corrective job."
            : `${formatCount(counts.open)} open${counts.overdue ? `, ${formatCount(counts.overdue)} overdue` : ""} · compliance ${compliance}`
        }
      />
      {data.notScheduled.length > 0 && <NotScheduledBanner groups={data.notScheduled} today={today} />}
      <InspectionsView
        rows={result.rows}
        total={result.total}
        params={{ ...params, page: result.page }}
        view={view}
        counts={counts}
        compliance={compliance}
        refs={data.refs}
        people={data.people}
        today={today}
        timeZone={timeZone}
        openId={openId}
        create={query.create === "1"}
        inBrowser
      />
    </>
  );
}
