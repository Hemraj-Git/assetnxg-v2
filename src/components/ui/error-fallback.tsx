"use client";

import { useEffect } from "react";
import { catchError, type ErrorInfo } from "next/error";
import { RotateCw, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { isOldVersionError } from "@/lib/app-version";

/**
 * What a person sees when a page can't load (usually a dropped connection):
 * a plain reason and "Try again", which fetches the page again without a full
 * reload. Never the error text from the server: in production that is only a
 * reference code (digest), shown small so support can find it in the logs.
 */
export function ErrorFallback({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  // A tab still running the version before a new release: only a reload helps.
  if (isOldVersionError(error)) {
    return (
      <div role="alert" className="flex flex-col items-start gap-3 px-(--gutter) pt-10 pb-6">
        <RotateCw aria-hidden className="size-6 text-primary" />
        <h1 className="text-page">A new version of AssetNXG is out</h1>
        <p className="max-w-prose text-text-2">This tab still has the older one. Reload to carry on.</p>
        <Button type="button" onClick={() => window.location.reload()}>
          <RotateCw aria-hidden /> Reload
        </Button>
      </div>
    );
  }

  const digest = typeof error === "object" && error && "digest" in error ? String((error as { digest?: unknown }).digest ?? "") : "";

  return (
    <div role="alert" className="flex flex-col items-start gap-3 px-(--gutter) pt-10 pb-6">
      <TriangleAlert aria-hidden className="size-6 text-warning" />
      <h1 className="text-page">This page couldn&apos;t load</h1>
      <p className="max-w-prose text-text-2">
        Something went wrong, often a dropped connection. Check you&apos;re online, then try again.
      </p>
      <Button type="button" onClick={() => retry()}>
        <RotateCw aria-hidden /> Try again
      </Button>
      {digest && <p className="text-small text-text-3">Reference: <span className="id">{digest}</span></p>}
    </div>
  );
}

/** The same, around part of a layout (e.g. the desk's page area), so the
 *  sidebar and header stay usable when only the page fails. */
export const SectionErrorBoundary = catchError((_props: object, { error, retry }: ErrorInfo) => (
  <ErrorFallback error={error} retry={retry} />
));
