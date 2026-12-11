"use client";

import { queryOptions } from "@tanstack/react-query";
import { PageBody, PageHeader } from "@/components/shell/page-header";
import { PageSkeleton } from "@/components/shell/page-skeleton";
import { ErrorFallback } from "@/components/ui/error-fallback";
import { PO_STATUS_LABEL, REQUEST_KIND_LABEL, isOpenPo } from "@/lib/procurement";
import type { PoRow } from "@/lib/purchase-orders-server";
import { getJson } from "@/lib/query/fetch-json";
import { qk } from "@/lib/query/keys";
import { useListData } from "@/lib/query/use-list-data";
import { applyTableParams, formatCount, parseTableParams, type TableDefaults } from "@/lib/table-params";
import { useUrlQuery } from "@/lib/use-url-query";
import type { PoList as PoData } from "./list-server";
import { PoView } from "./po-view";

const PO_TABLE: TableDefaults = { sortable: ["code", "vendor", "total", "status", "raised"], sort: "raised", dir: "desc" };
const searchText = (p: PoRow) => [p.code, p.vendorName, p.requisitionCode, p.title, PO_STATUS_LABEL[p.status], REQUEST_KIND_LABEL[p.kind]].join(" ");
const sortValue = (p: PoRow, c: string) =>
  c === "code" ? p.code : c === "vendor" ? p.vendorName : c === "total" ? p.total : c === "status" ? PO_STATUS_LABEL[p.status] : c === "raised" ? p.createdAt : null;

const poQuery = (orgId: string) =>
  queryOptions({ queryKey: qk.list(orgId, "purchase-orders"), queryFn: ({ signal }) => getJson<PoData>("/api/q/purchase-orders", signal) });

/** Purchase orders, kept in the browser (TanStack Query). */
export function PoList({ orgId, renderedAt }: { orgId: string; renderedAt: number }) {
  const { data, error, refetch } = useListData(poQuery(orgId), renderedAt);
  const query = useUrlQuery();
  if (error && !data) return <ErrorFallback error={error} retry={() => void refetch()} />;
  if (!data) return <PageSkeleton />;

  const all = data.rows;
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
        currency={data.currency}
        inBrowser
      />
    </PageBody>
  );
}
