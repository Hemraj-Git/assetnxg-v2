"use client";

import { ErrorFallback } from "@/components/ui/error-fallback";

// A page here failed to load (often a dropped connection): a plain reason
// and "Try again", instead of a broken page.
export default function PageError({ error, retry }: { error: unknown; retry: () => void }) {
  return <ErrorFallback error={error} retry={retry} />;
}
