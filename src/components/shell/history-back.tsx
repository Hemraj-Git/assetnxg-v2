"use client";

import { useRouter } from "next/navigation";
import { ChevronLeft } from "lucide-react";

/** "‹ Back" for a page that can be opened from anywhere: the previous page,
 *  or `fallback` when there is none (a new tab, a link from outside). */
export function HistoryBack({ fallback, label = "Back" }: { fallback: string; label?: string }) {
  const router = useRouter();
  return (
    <button
      type="button"
      onClick={() => (window.history.length > 1 ? router.back() : router.push(fallback))}
      className="flex w-fit cursor-pointer items-center gap-1 text-small text-text-2 hover:text-text print:hidden"
    >
      <ChevronLeft aria-hidden className="size-3.5" /> {label}
    </button>
  );
}
