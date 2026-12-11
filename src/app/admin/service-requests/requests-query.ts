import { queryOptions } from "@tanstack/react-query";
import { getJson } from "@/lib/query/fetch-json";
import { qk } from "@/lib/query/keys";
import type { RequestList } from "./list-server";

export const requestsQuery = (orgId: string) =>
  queryOptions({
    queryKey: qk.list(orgId, "service-requests"),
    queryFn: ({ signal }) => getJson<RequestList>("/api/q/service-requests", signal),
  });
