"use client";

import { queryOptions } from "@tanstack/react-query";
import { PageHeader } from "@/components/shell/page-header";
import { PageSkeleton } from "@/components/shell/page-skeleton";
import { ErrorFallback } from "@/components/ui/error-fallback";
import { getJson } from "@/lib/query/fetch-json";
import { qk } from "@/lib/query/keys";
import { useListData } from "@/lib/query/use-list-data";
import { applyTableParams, formatCount, pageContaining, parseTableParams } from "@/lib/table-params";
import { useUrlQuery } from "@/lib/use-url-query";
import { CONTRACTS_TABLE, applyContractFilters, contractSearchText, contractSortValue, parseContractFilters } from "./contracts-table";
import { ContractsView } from "./contracts-view";
import type { ContractList } from "./list-server";

const contractsQuery = (orgId: string) =>
  queryOptions({ queryKey: qk.list(orgId, "contracts"), queryFn: ({ signal }) => getJson<ContractList>("/api/q/contracts", signal) });

/** Warranty and AMC contracts (owner, 18-11-2026), kept in the browser (TanStack Query). */
export function ContractsList({ orgId, timeZone, renderedAt }: { orgId: string; timeZone: string; renderedAt: number }) {
  const { data, error, refetch } = useListData(contractsQuery(orgId), renderedAt);
  const query = useUrlQuery();
  if (error && !data) return <ErrorFallback error={error} retry={() => void refetch()} />;
  if (!data) return <PageSkeleton />;

  const all = data.rows;
  const filters = parseContractFilters(query);
  let params = parseTableParams(query, CONTRACTS_TABLE);
  const filtered = applyContractFilters(all, filters);
  const fns = { searchText: contractSearchText, sortValue: contractSortValue };
  // From an alert (?open=): the page holding that contract, drawer open.
  const wanted = typeof query.open === "string" ? query.open : null;
  const page = wanted ? pageContaining(filtered, params, fns, (r) => r.id === wanted) : null;
  if (page) params = { ...params, page };
  const result = applyTableParams(filtered, params, fns);
  const openId = wanted && result.rows.some((r) => r.id === wanted) ? wanted : null;
  const attention = all.filter((c) => c.state === "ends_soon" || c.state === "ended").length;

  return (
    <>
      <PageHeader
        title="Warranty & AMC"
        description={
          all.length === 0
            ? "Warranties and maintenance contracts, each covering one asset or many."
            : `${formatCount(all.length)} ${all.length === 1 ? "contract" : "contracts"}${attention ? `, ${attention} ending or ended without a renewal` : ""}`
        }
      />
      <ContractsView
        rows={result.rows}
        total={result.total}
        params={{ ...params, page: result.page }}
        everyone={all.length}
        attention={attention}
        filters={filters}
        refs={data.refs}
        documents={data.documents}
        timeZone={timeZone}
        openId={openId}
        reminders={data.reminders}
        inBrowser
      />
    </>
  );
}
