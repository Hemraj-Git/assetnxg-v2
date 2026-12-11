"use client";

import { queryOptions } from "@tanstack/react-query";
import { PageHeader } from "@/components/shell/page-header";
import { PageSkeleton } from "@/components/shell/page-skeleton";
import { ErrorFallback } from "@/components/ui/error-fallback";
import { getJson } from "@/lib/query/fetch-json";
import { qk } from "@/lib/query/keys";
import { useListData } from "@/lib/query/use-list-data";
import { applyTableParams, parseTableParams } from "@/lib/table-params";
import { useUrlQuery } from "@/lib/use-url-query";
import type { VendorList } from "./list-server";
import { VENDORS_TABLE, vendorSearchText, vendorSortValue } from "./vendors-table";
import { VendorsView } from "./vendors-view";

const vendorsQuery = (orgId: string) =>
  queryOptions({ queryKey: qk.list(orgId, "vendors"), queryFn: ({ signal }) => getJson<VendorList>("/api/q/vendors", signal) });

/** Vendors (02 "Vendors"), kept in the browser (TanStack Query). */
export function VendorsList({ orgId, renderedAt }: { orgId: string; renderedAt: number }) {
  const { data, error, refetch } = useListData(vendorsQuery(orgId), renderedAt);
  const query = useUrlQuery();
  if (error && !data) return <ErrorFallback error={error} retry={() => void refetch()} />;
  if (!data) return <PageSkeleton />;

  const { vendors, categories } = data;
  const category = typeof query.category === "string" && categories.some((c) => c.id === query.category) ? query.category : null;
  const scoped = category ? vendors.filter((v) => v.categoryIds.includes(category)) : vendors;
  const params = parseTableParams(query, VENDORS_TABLE);
  const result = applyTableParams(scoped, params, { searchText: vendorSearchText, sortValue: vendorSortValue });

  return (
    <>
      <PageHeader title="Vendors" description={`${vendors.length} ${vendors.length === 1 ? "vendor" : "vendors"}`} />
      <VendorsView
        rows={result.rows}
        total={result.total}
        params={{ ...params, page: result.page }}
        everyone={vendors.length}
        category={category}
        categories={categories}
        inBrowser
      />
    </>
  );
}
