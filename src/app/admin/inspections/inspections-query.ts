import { queryOptions } from "@tanstack/react-query";
import { getJson } from "@/lib/query/fetch-json";
import { qk } from "@/lib/query/keys";
import type { InspectionList } from "./list-server";

export const inspectionsQuery = (orgId: string) =>
  queryOptions({
    queryKey: qk.list(orgId, "inspections"),
    queryFn: ({ signal }) => getJson<InspectionList>("/api/q/inspections", signal),
  });
