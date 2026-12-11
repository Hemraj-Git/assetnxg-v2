"use client";

import type { ReactNode } from "react";
import { useState } from "react";
import { queryOptions } from "@tanstack/react-query";
import { BackLink, PageBody, PageHeader } from "@/components/shell/page-header";
import { PageSkeleton } from "@/components/shell/page-skeleton";
import { ErrorFallback } from "@/components/ui/error-fallback";
import { getJson } from "@/lib/query/fetch-json";
import { qk } from "@/lib/query/keys";
import { useListData } from "@/lib/query/use-list-data";
import { applyTableParams, formatCount, parseTableParams } from "@/lib/table-params";
import { useUrlQuery } from "@/lib/use-url-query";
import type { RequisitionList } from "./list-server";
import {
  REQUISITIONS_TABLE,
  WAITING_TABLE,
  inRequisitionView,
  parseRequisitionView,
  requisitionSearchText,
  requisitionSortValue,
  requisitionViewCounts,
  type RequisitionView,
} from "./requisitions-table";
import { RequisitionsView, type ListedRow } from "./requisitions-view";

/** Which list: all (with tabs), what waits for me, or my departments'. */
export type RequisitionsMode =
  | { kind: "all" }
  | { kind: "waiting"; none: string }
  | { kind: "department"; departmentIds: string[] };

const requisitionsQuery = (orgId: string) =>
  queryOptions({ queryKey: qk.list(orgId, "requisitions"), queryFn: ({ signal }) => getJson<RequisitionList>("/api/q/requisitions", signal) });

/**
 * Requisitions for three pages (Purchases, Waiting for me, My department),
 * kept in the browser (TanStack Query): tabs, search, sort and pages ask the
 * server nothing. RLS decides which requisitions there are at all.
 */
export function RequisitionsBrowser({
  orgId,
  me,
  title,
  mode,
  defaultView,
  timeZone,
  above,
  back,
  renderedAt,
}: {
  orgId: string;
  me: string;
  title: string;
  mode: RequisitionsMode;
  /** The procurement roles start on what waits for them; other staff on their own. */
  defaultView: RequisitionView;
  timeZone: string;
  above?: ReactNode;
  back?: { href: string; label: string };
  renderedAt: number;
}) {
  const { data, error, refetch } = useListData(requisitionsQuery(orgId), renderedAt);
  const query = useUrlQuery();
  const [now] = useState(() => new Date().toISOString());
  if (error && !data) return <ErrorFallback error={error} retry={() => void refetch()} />;
  if (!data) return <PageSkeleton />;

  const all = data.rows;
  const depts = mode.kind === "department" ? new Set(mode.departmentIds) : null;
  const keep =
    mode.kind === "waiting"
      ? (r: ListedRow) => r.next !== null
      : depts
        ? (r: ListedRow) => depts.has(r.departmentId) && (r.status !== "draft" || r.requesterId === me)
        : null;
  const view = parseRequisitionView(query.view, defaultView);
  const filtered = keep ? all.filter(keep) : all.filter((r) => inRequisitionView(r, view, me));
  const waiting = mode.kind === "waiting" || (mode.kind === "all" && view === "waiting");
  const params = parseTableParams(query, waiting ? WAITING_TABLE : REQUISITIONS_TABLE);
  const result = applyTableParams(filtered, params, { searchText: requisitionSearchText, sortValue: requisitionSortValue });
  const counts = requisitionViewCounts(all, me);
  const shown = filtered.length;
  const description =
    mode.kind === "waiting"
      ? counts.waiting
        ? `${formatCount(counts.waiting)} ${counts.waiting === 1 ? "requisition waits" : "requisitions wait"} for you`
        : mode.none
      : mode.kind === "department"
        ? `${formatCount(shown)} ${shown === 1 ? "requisition" : "requisitions"}`
        : counts.waiting
          ? `${formatCount(counts.waiting)} waiting for you · ${formatCount(counts.open)} in progress`
          : `${formatCount(counts.open)} in progress · ${formatCount(all.length)} in all`;
  const fixed =
    mode.kind === "waiting" ? { empty: `${mode.none}.` } : mode.kind === "department" ? { empty: "Your department hasn't raised a requisition yet." } : undefined;

  return (
    <PageBody>
      {back && <BackLink href={back.href}>{back.label}</BackLink>}
      <PageHeader title={title} description={description} />
      {above}
      <RequisitionsView
        rows={result.rows}
        total={result.total}
        params={{ ...params, page: result.page }}
        view={view}
        fixed={fixed}
        defaultView={defaultView}
        counts={counts}
        waiting={waiting}
        currency={data.currency}
        timeZone={timeZone}
        now={now}
        inBrowser
      />
    </PageBody>
  );
}
