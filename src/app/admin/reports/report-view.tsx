"use client";

import Link from "next/link";
import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import { ChevronLeft } from "lucide-react";
import { PageBody, PageHeader } from "@/components/shell/page-header";
import { PageSkeleton } from "@/components/shell/page-skeleton";
import { ErrorFallback } from "@/components/ui/error-fallback";
import { formatDate, todayIso } from "@/lib/dates";
import { ITEM_TYPE_LABEL } from "@/lib/procurement";
import { getJson } from "@/lib/query/fetch-json";
import { qk } from "@/lib/query/keys";
import { useListData } from "@/lib/query/use-list-data";
import { filterQuery, findReport, parseFilters } from "@/lib/reports";
import { useUrlQuery } from "@/lib/use-url-query";
import { ReportFilters, ReportTable } from "./report-parts";
import type { ReportPageData } from "./report-server";

const reportQuery = (orgId: string, key: string, qs: string) =>
  queryOptions({
    queryKey: qk.list(orgId, "report", key, qs),
    queryFn: ({ signal }) => getJson<ReportPageData>(`/api/q/reports/${encodeURIComponent(key)}${qs ? `?${qs}` : ""}`, signal),
    // New filters keep the last rows on screen until the new ones arrive.
    placeholderData: keepPreviousData,
  });

/**
 * One report (filters in the address, a sortable table with totals and a
 * note, Refresh, Print / PDF and Export CSV with the same filters), kept in
 * the browser (TanStack Query): going back to a report already seen, or to
 * filters already used, shows it at once.
 */
export function ReportView({ orgId, orgName, reportKey, timeZone, renderedAt }: { orgId: string; orgName: string; reportKey: string; timeZone: string; renderedAt: number }) {
  const def = findReport(reportKey)!;
  const query = useUrlQuery();
  const today = todayIso(timeZone);
  const filters = parseFilters(query, today);
  const qs = filterQuery(filters, def);
  const { data, error, refetch, isFetching } = useListData(reportQuery(orgId, def.key, qs), renderedAt);
  if (error && !data) return <ErrorFallback error={error} retry={() => void refetch()} />;
  if (!data) return <PageSkeleton />;

  const { places, people, departments } = data;
  const scope = [
    def.filters.includes("dates") ? `${def.dateLabel ?? "Dates"} ${formatDate(filters.from)} to ${formatDate(filters.to)}` : null,
    filters.place ? places.find((p) => p.value === filters.place)?.label : null,
    filters.asset ? `asset “${filters.asset}”` : null,
    filters.person ? people.find((p) => p.id === filters.person)?.name : null,
    def.filters.includes("department") && filters.department ? departments.find((d) => d.id === filters.department)?.name : null,
    def.filters.includes("type") && filters.type ? `${ITEM_TYPE_LABEL[filters.type].toLowerCase()}s only` : null,
  ].filter(Boolean);

  return (
    <PageBody>
      <Link href="/admin/reports" className="flex w-fit items-center gap-1 text-small text-text-2 hover:text-text print:hidden">
        <ChevronLeft aria-hidden className="size-3.5" /> Reports
      </Link>
      <PageHeader title={def.title} description={`${orgName} · ${scope.length ? scope.join(" · ") : "all records"} · made ${formatDate(today)}`} />
      <ReportFilters
        key={qs}
        filters={def.filters}
        values={filters}
        dateLabel={def.dateLabel}
        places={places}
        people={people}
        departments={departments}
      />
      <ReportTable
        result={data.result}
        timeZone={timeZone}
        csvHref={`/admin/reports/${def.key}/csv${qs ? `?${qs}` : ""}`}
        onRefresh={() => void refetch()}
        refreshing={isFetching}
      />
    </PageBody>
  );
}
