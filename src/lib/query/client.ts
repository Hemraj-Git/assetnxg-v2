import { QueryClient } from "@tanstack/react-query";
import { shouldRetry } from "./fetch-json";

// One set of defaults for the browser cache and for server prefetching.
// Tuned for a small database (Supabase Free): data counts as fresh for a
// minute, nothing refetches just because the window got focus (only the
// bell asks for that), and a failed read is retried at most once.

export const STALE_MS = 60_000;

export function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: STALE_MS,
        gcTime: 10 * 60_000,
        refetchOnWindowFocus: false,
        retry: shouldRetry,
      },
    },
  });
}
