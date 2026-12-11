import { queryOptions } from "@tanstack/react-query";
import type { RoomsInUseData } from "@/lib/rooms-in-use";
import { getJson } from "./fetch-json";
import { qk } from "./keys";

export const roomsInUseQuery = (orgId: string) =>
  queryOptions({
    queryKey: qk.roomsInUse(orgId),
    queryFn: ({ signal }) => getJson<RoomsInUseData>("/api/q/rooms-in-use", signal),
  });
