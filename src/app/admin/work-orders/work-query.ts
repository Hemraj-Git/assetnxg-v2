import { queryOptions } from "@tanstack/react-query";
import { getJson } from "@/lib/query/fetch-json";
import { qk } from "@/lib/query/keys";
import type { WorkKind } from "@/lib/work-orders";
import type { WorkList } from "./list-server";

export const workQuery = (orgId: string, kind: WorkKind | null) =>
  queryOptions({
    queryKey: qk.list(orgId, "work-orders", kind ?? "all"),
    queryFn: ({ signal }) => getJson<WorkList>(`/api/q/work-orders${kind ? `?kind=${kind}` : ""}`, signal),
  });
