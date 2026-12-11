"use client";

import { RotateCw, WifiOff } from "lucide-react";
import { FieldSkeleton } from "../field-skeleton";

/** While a tab's first list loads, or when it couldn't load at all. */
export function TabLoading() {
  return <FieldSkeleton />;
}

export function TabError({ retry }: { retry: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-3 p-4">
      <WifiOff aria-hidden className="size-6 text-warning" />
      <h1 className="m-0 text-[22px] font-bold">This couldn&apos;t load</h1>
      <p className="m-0 text-base text-text-2">Often a weak connection. Check you&apos;re online, then try again.</p>
      <button type="button" onClick={retry} className="inline-flex h-11 items-center gap-2 rounded-md bg-primary px-4 font-medium text-on-primary">
        <RotateCw aria-hidden className="size-4" /> Try again
      </button>
    </div>
  );
}
