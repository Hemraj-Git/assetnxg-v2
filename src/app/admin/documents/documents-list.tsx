"use client";

import { queryOptions } from "@tanstack/react-query";
import { PageHeader } from "@/components/shell/page-header";
import { PageSkeleton } from "@/components/shell/page-skeleton";
import { ErrorFallback } from "@/components/ui/error-fallback";
import { formatFileSize } from "@/lib/documents";
import { getJson } from "@/lib/query/fetch-json";
import { qk } from "@/lib/query/keys";
import { useListData } from "@/lib/query/use-list-data";
import { applyTableParams, formatCount, parseTableParams } from "@/lib/table-params";
import { useUrlQuery } from "@/lib/use-url-query";
import { DOCUMENTS_TABLE, applyDocumentFilters, documentSearchText, documentSortValue, parseDocumentFilters } from "./documents-table";
import { DocumentsView } from "./documents-view";
import type { DocumentList } from "./list-server";

const documentsQuery = (orgId: string) =>
  queryOptions({ queryKey: qk.list(orgId, "documents"), queryFn: ({ signal }) => getJson<DocumentList>("/api/q/documents", signal) });

/** The documents library (02 "Documents"), kept in the browser (TanStack Query). */
export function DocumentsList({ orgId, timeZone, renderedAt }: { orgId: string; timeZone: string; renderedAt: number }) {
  const { data, error, refetch } = useListData(documentsQuery(orgId), renderedAt);
  const query = useUrlQuery();
  if (error && !data) return <ErrorFallback error={error} retry={() => void refetch()} />;
  if (!data) return <PageSkeleton />;

  const all = data.rows;
  const filters = parseDocumentFilters(query);
  const params = parseTableParams(query, DOCUMENTS_TABLE);
  const result = applyTableParams(applyDocumentFilters(all, filters), params, { searchText: documentSearchText, sortValue: documentSortValue });
  const unlinked = all.filter((d) => d.assetIds.length + d.contractIds.length + d.spareIds.length === 0).length;
  const bytes = all.reduce((sum, d) => sum + d.fileSize, 0);

  return (
    <>
      <PageHeader
        title="Documents"
        description={
          all.length === 0
            ? "Invoices, warranty cards, user guides and AMC contracts, linked to the assets they belong to."
            : `${formatCount(all.length)} ${all.length === 1 ? "document" : "documents"} · ${formatFileSize(bytes)}${unlinked ? ` · ${unlinked} not linked to anything` : ""}`
        }
      />
      <DocumentsView
        rows={result.rows}
        total={result.total}
        params={{ ...params, page: result.page }}
        everyone={all.length}
        unlinked={unlinked}
        filters={filters}
        refs={data.refs}
        timeZone={timeZone}
        inBrowser
      />
    </>
  );
}
