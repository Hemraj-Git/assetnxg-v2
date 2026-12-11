import { queryOptions } from "@tanstack/react-query";
import { getJson } from "@/lib/query/fetch-json";
import { qk } from "@/lib/query/keys";
import type { AssetList } from "./list-server";

export const assetsQuery = (orgId: string) =>
  queryOptions({
    queryKey: qk.list(orgId, "assets"),
    queryFn: ({ signal }) => getJson<AssetList>("/api/q/assets", signal),
  });
