"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useMoney } from "@/components/org-format";
import type { Tile } from "@/lib/procurement-dashboard";
import { formatCount } from "@/lib/table-params";
import { cn } from "cn";

/** What is waiting for this person: a tile per kind of work. */
export function WaitingTiles({ tiles, currency }: { tiles: readonly Tile[]; currency: string }) {
  const { amount } = useMoney();
  return (
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {tiles.map((t) => (
        <li key={t.key}>
          <Link
            href={t.href}
            className={cn(
              "group flex h-full flex-col gap-1.5 rounded-md border bg-surface p-4 no-underline hover:bg-sunken",
              t.count ? "border-primary/40" : "border-border",
            )}
          >
            <span className="text-small text-text-2">{t.label}</span>
            <span className="flex items-end justify-between gap-2">
              <span className={cn("text-kpi font-semibold tabular-nums", t.count ? "text-text" : "text-text-3")}>{formatCount(t.count)}</span>
              <ArrowRight aria-hidden className="mb-1.5 size-4 text-text-3 group-hover:text-text" />
            </span>
            {t.amount ? (
              <span className="text-caption text-text-2 tabular-nums">
                {currency} {amount(t.amount)}
              </span>
            ) : null}
            {t.hint ? <span className="text-caption text-text-3">{t.hint}</span> : null}
          </Link>
        </li>
      ))}
    </ul>
  );
}
