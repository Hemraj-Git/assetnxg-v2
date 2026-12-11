"use client";

import { useEffect, useRef } from "react";
import { useQuery, useQueryClient, type QueryKey, type UseQueryOptions } from "@tanstack/react-query";

/**
 * A list's data from TanStack Query, kept fresh when the server page
 * re-renders. Saving still goes through Server Actions, which end with
 * refresh(): the page renders again and passes a new `renderedAt`, and that
 * reloads this list (and nothing else). Moving between pages shows the kept
 * list at once and refreshes it in the background when it is over a minute
 * old.
 */
export function useListData<T, K extends QueryKey>(options: UseQueryOptions<T, Error, T, K>, renderedAt: number) {
  const queryClient = useQueryClient();
  const seen = useRef(renderedAt);
  useEffect(() => {
    if (seen.current === renderedAt) return;
    seen.current = renderedAt;
    void queryClient.invalidateQueries({ queryKey: options.queryKey });
  }, [renderedAt, options.queryKey, queryClient]);
  return useQuery(options);
}
