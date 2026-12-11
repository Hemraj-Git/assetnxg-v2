"use client";

import { queryOptions } from "@tanstack/react-query";
import { getJson } from "@/lib/query/fetch-json";
import { qk } from "@/lib/query/keys";
import { useListData } from "@/lib/query/use-list-data";
import type { InspectionsTab, JobsTab, RequestsTab } from "../tabs-server";

type TabName = "tasks" | "cleaning" | "inspections" | "requests";
type TabData = { tasks: JobsTab; cleaning: JobsTab; inspections: InspectionsTab; requests: RequestsTab };

const tabQuery = <T extends TabName>(orgId: string, tab: T) =>
  queryOptions({ queryKey: qk.list(orgId, "mobile", tab), queryFn: ({ signal }) => getJson<TabData[T]>(`/api/q/mobile/${tab}`, signal) });

/**
 * A field-app tab's data, kept in the browser (TanStack Query): switching
 * tabs shows the kept list at once and refreshes it quietly when it is over
 * a minute old; a save (refresh) reloads it. A weak connection keeps the
 * last list on screen.
 */
export function useTabData<T extends TabName>(orgId: string, tab: T, renderedAt: number) {
  return useListData(tabQuery(orgId, tab), renderedAt);
}
