import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import type { Period } from "@/lib/dashboard";
import { getJson } from "@/lib/query/fetch-json";
import { qk } from "@/lib/query/keys";
import type { DashboardData } from "./dashboard-data";

/** The dashboard's figures for one period, and the client's "today". */
export type DashboardAnswer = DashboardData & { today: string };

export const dashboardQuery = (orgId: string, period: Period) =>
  queryOptions({
    queryKey: qk.list(orgId, "dashboard", String(period)),
    queryFn: ({ signal }) => getJson<DashboardAnswer>(`/api/q/dashboard?period=${period}`, signal),
    // A new period keeps the old figures on screen until the new ones arrive.
    placeholderData: keepPreviousData,
  });
