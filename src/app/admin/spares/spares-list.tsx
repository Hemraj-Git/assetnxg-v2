"use client";

import { useMoney } from "@/components/org-format";
import Link from "next/link";
import { queryOptions } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { PageHeader } from "@/components/shell/page-header";
import { PageSkeleton } from "@/components/shell/page-skeleton";
import { Button } from "@/components/ui/button";
import { ErrorFallback } from "@/components/ui/error-fallback";
import { FormMessage } from "@/components/ui/field";
import { getJson } from "@/lib/query/fetch-json";
import { qk } from "@/lib/query/keys";
import { useListData } from "@/lib/query/use-list-data";
import { applyTableParams, formatCount, parseTableParams } from "@/lib/table-params";
import { useUrlQuery } from "@/lib/use-url-query";
import type { SpareList } from "./list-server";
import { SPARES_TABLE, applySpareFilters, parseSpareFilters, spareSearchText, spareSortValue } from "./spares-table";
import { SparesView } from "./spares-view";

const sparesQuery = (orgId: string) =>
  queryOptions({ queryKey: qk.list(orgId, "spares"), queryFn: ({ signal }) => getJson<SpareList>("/api/q/spares", signal) });

/** Spares in stock (02 "Spares (Inventory Hub)"), kept in the browser (TanStack Query). */
export function SparesList({ orgId, renderedAt }: { orgId: string; renderedAt: number }) {
  const { amount, symbol } = useMoney();
  const { data, error, refetch } = useListData(sparesQuery(orgId), renderedAt);
  const query = useUrlQuery();
  if (error && !data) return <ErrorFallback error={error} retry={() => void refetch()} />;
  if (!data) return <PageSkeleton />;

  const { rows: all, categories, ready } = data;
  const filters = parseSpareFilters(query, new Set(categories.map((c) => c.id)));
  const params = parseTableParams(query, SPARES_TABLE);
  const result = applyTableParams(applySpareFilters(all, filters), params, { searchText: spareSearchText, sortValue: spareSortValue });
  const low = all.filter((s) => s.state === "low").length;
  const out = all.filter((s) => s.state === "out").length;
  const value = all.reduce((sum, s) => sum + (s.value ?? 0), 0);

  return (
    <>
      <PageHeader
        title="Spares & inventory"
        description={
          all.length === 0
            ? "Spare parts and equipment in store, with their stock and history."
            : `${formatCount(all.length)} ${all.length === 1 ? "spare" : "spares"}${value ? ` · ${symbol} ${amount(value)} in stock` : ""}`
        }
        actions={
          ready ? (
            <Button asChild>
              <Link href="/admin/spares/new">
                <Plus aria-hidden /> Add spare
              </Link>
            </Button>
          ) : undefined
        }
      />
      {!ready && <FormMessage tone="error">Before adding spares, add at least one sub-category (Categories).</FormMessage>}
      <SparesView
        rows={result.rows}
        total={result.total}
        params={{ ...params, page: result.page }}
        everyone={all.length}
        low={low}
        out={out}
        filters={filters}
        categories={categories}
        canAdd={ready}
        inBrowser
      />
    </>
  );
}
