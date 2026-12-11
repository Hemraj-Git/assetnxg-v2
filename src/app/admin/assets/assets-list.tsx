"use client";

import Link from "next/link";
import { Plus } from "lucide-react";
import { PageHeader } from "@/components/shell/page-header";
import { PageSkeleton } from "@/components/shell/page-skeleton";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/field";
import { ErrorFallback } from "@/components/ui/error-fallback";
import { useListData } from "@/lib/query/use-list-data";
import { applyTableParams, formatCount, parseTableParams } from "@/lib/table-params";
import { useUrlQuery } from "@/lib/use-url-query";
import { assetsQuery } from "./assets-query";
import { ASSETS_TABLE, applyAssetFilters, assetSearchText, assetSortValue, parseAssetFilters, statusCounts } from "./assets-table";
import { AssetsView } from "./assets-view";

/**
 * The Assets list (02 "Assets"): every asset is kept in the browser
 * (TanStack Query), and search, filters, status tabs, sort and pages work on
 * it there: changing them asks the server for nothing.
 */
export function AssetsList({ orgId, canEdit, renderedAt }: { orgId: string; canEdit: boolean; renderedAt: number }) {
  const { data, error, refetch } = useListData(assetsQuery(orgId), renderedAt);
  const query = useUrlQuery();
  if (error && !data) return <ErrorFallback error={error} retry={() => void refetch()} />;
  if (!data) return <PageSkeleton />;

  const { rows: all, refs } = data;
  const filters = parseAssetFilters(query, {
    campus: new Set(refs.campuses.map((x) => x.id)),
    building: new Set(refs.buildings.map((x) => x.id)),
    room: new Set(refs.rooms.map((x) => x.id)),
    category: new Set(refs.categories.map((x) => x.id)),
    sub: new Set(refs.subCategories.map((x) => x.id)),
  });
  // Status tabs count within the other filters.
  const withoutStatus = applyAssetFilters(all, { ...filters, status: null });
  const counts = statusCounts(withoutStatus);
  const filtered = filters.status ? withoutStatus.filter((a) => a.status === filters.status) : withoutStatus;
  const params = parseTableParams(query, ASSETS_TABLE);
  const result = applyTableParams(filtered, params, { searchText: assetSearchText, sortValue: assetSortValue });
  const campuses = new Set(all.map((a) => a.campusId)).size;
  const ready = refs.rooms.length > 0 && refs.subCategories.length > 0;

  return (
    <>
      <PageHeader
        title="Assets"
        description={
          all.length === 0
            ? "Everything you maintain: equipment, fittings and furniture."
            : `${formatCount(all.length)} ${all.length === 1 ? "asset" : "assets"}${campuses > 1 ? ` across ${campuses} campuses` : ""}`
        }
        actions={
          ready && canEdit ? (
            <Button asChild>
              <Link href="/admin/assets/new">
                <Plus aria-hidden /> Add asset
              </Link>
            </Button>
          ) : undefined
        }
      />
      {!ready && canEdit && (
        <FormMessage tone="error">Before adding assets, add at least one room (Locations) and one sub-category (Categories).</FormMessage>
      )}
      <AssetsView
        rows={result.rows}
        total={result.total}
        params={{ ...params, page: result.page }}
        everyone={all.length}
        counts={counts}
        filters={filters}
        refs={refs}
        canAdd={ready && canEdit}
        canEdit={canEdit}
        inBrowser
      />
    </>
  );
}
