"use client";

import { useSearchParams } from "next/navigation";
import { useMemo } from "react";

/** The address's query as the server pages read it (searchParams). */
export function useUrlQuery(): Record<string, string | string[]> {
  const params = useSearchParams();
  return useMemo(() => {
    const out: Record<string, string | string[]> = {};
    for (const key of new Set(params.keys())) {
      const all = params.getAll(key);
      out[key] = all.length > 1 ? all : all[0];
    }
    return out;
  }, [params]);
}

/**
 * Change the address without asking the server: the list filters, sorts and
 * pages in the browser, so Back and shared links still work but nothing is
 * fetched. (Next.js keeps useSearchParams in step with replaceState.)
 */
export function replaceQuery(next: URLSearchParams) {
  const qs = next.toString();
  window.history.replaceState(null, "", `${window.location.pathname}${qs ? `?${qs}` : ""}${window.location.hash}`);
}
