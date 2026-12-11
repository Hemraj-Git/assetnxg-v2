import { queryOptions } from "@tanstack/react-query";
import type { NotificationItem } from "@/lib/notifications";
import { getJson } from "./fetch-json";
import { qk } from "./keys";

// What the desk's frame shows on every page: the bell and the menu badges.
// The server puts the first answer in the page (HydrationBoundary); after
// that TanStack Query keeps it, and live changes refresh only these.

export type BellData = { items: NotificationItem[]; unread: number };
/** How many wait, by menu address (e.g. "/admin/procurement"). */
export type NavBadges = Record<string, number>;

export const bellQuery = (orgId: string) =>
  queryOptions({
    queryKey: qk.bell(orgId),
    queryFn: ({ signal }) => getJson<BellData>("/api/q/bell", signal),
    // The bell is the one thing worth re-checking when you come back to the tab.
    refetchOnWindowFocus: true,
  });

export const navBadgesQuery = (orgId: string) =>
  queryOptions({
    queryKey: qk.navBadges(orgId),
    queryFn: ({ signal }) => getJson<NavBadges>("/api/q/nav-badges", signal),
  });
