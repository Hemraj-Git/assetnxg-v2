"use client";

import { useState } from "react";
import { PageHeader } from "@/components/shell/page-header";
import { PageSkeleton } from "@/components/shell/page-skeleton";
import { ErrorFallback } from "@/components/ui/error-fallback";
import { useListData } from "@/lib/query/use-list-data";
import type { RequestKind } from "@/lib/service-requests";
import { applyTableParams, formatCount, pageContaining, parseTableParams } from "@/lib/table-params";
import { useUrlQuery } from "@/lib/use-url-query";
import { requestsQuery } from "./requests-query";
import { REQUESTS_TABLE, inRequestView, parseRequestView, requestSearchText, requestSortValue, requestViewCounts } from "./requests-table";
import { RequestsView } from "./requests-view";

/** Service requests (02 "Service requests (desk)"), kept in the browser
 *  (TanStack Query): views, search, sort and pages ask the server nothing. */
export function RequestsList({ orgId, kinds, timeZone, renderedAt }: { orgId: string; kinds: RequestKind[]; timeZone: string; renderedAt: number }) {
  const { data, error, refetch } = useListData(requestsQuery(orgId), renderedAt);
  const query = useUrlQuery();
  // "Now" for the SLA wording; the view moves it on each minute.
  const [now] = useState(() => new Date());
  if (error && !data) return <ErrorFallback error={error} retry={() => void refetch()} />;
  if (!data) return <PageSkeleton />;

  const all = data.rows;
  const view = parseRequestView(query);
  let params = parseTableParams(query, REQUESTS_TABLE);
  const filtered = all.filter((r) => inRequestView(r, view, now));
  const fns = { searchText: requestSearchText, sortValue: requestSortValue };
  // ?open=<id> (a notification) lands on the page that holds it.
  const wanted = typeof query.open === "string" ? query.open : null;
  const page = wanted ? pageContaining(filtered, params, fns, (r) => r.id === wanted) : null;
  if (page) params = { ...params, page };
  const result = applyTableParams(filtered, params, fns);
  const counts = requestViewCounts(all, now);
  const openId = wanted && result.rows.some((r) => r.id === wanted) ? wanted : null;

  return (
    <>
      <PageHeader
        title="Service requests"
        description={
          counts.all === 0
            ? "Problems people report, from a QR scan, the field app or the desk."
            : `${formatCount(counts.active)} open${counts.no_job ? `, ${formatCount(counts.no_job)} waiting for a job` : ""}${
                counts.overdue ? `, ${formatCount(counts.overdue)} past SLA` : ""
              }`
        }
      />
      <RequestsView
        rows={result.rows}
        total={result.total}
        params={{ ...params, page: result.page }}
        view={view}
        counts={counts}
        kinds={kinds}
        refs={data.refs}
        people={data.people}
        sla={data.sla}
        openId={openId}
        create={query.create === "1"}
        timeZone={timeZone}
        nowIso={now.toISOString()}
        inBrowser
      />
    </>
  );
}
