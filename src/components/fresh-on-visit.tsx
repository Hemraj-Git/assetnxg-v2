"use client";

import { Fragment, type ReactNode } from "react";
import { useRouter } from "next/navigation";

/** A form that starts again each time its page is opened. With
 *  cacheComponents Next keeps the last pages alive, hidden, with all they
 *  hold, and ignores the query string when it brings one back: a "new" form
 *  came back filled in and, remembering the record it had saved, saved over
 *  it. The browser's Back and Forward still restore what was typed.
 *  See node_modules/next/dist/docs/01-app/02-guides/preserving-ui-state.md. */
export function FreshOnVisit({ children }: { children: ReactNode }) {
  const { bfcacheId } = useRouter();
  return <Fragment key={bfcacheId}>{children}</Fragment>;
}
