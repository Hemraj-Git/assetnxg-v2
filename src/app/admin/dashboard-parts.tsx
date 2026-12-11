"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { Inbox, X } from "lucide-react";
import dynamic from "next/dynamic";
import type { Series } from "@/components/charts/charts";
import { Skel } from "@/components/shell/page-skeleton";
import { Button } from "@/components/ui/button";
import { inputClass } from "@/components/ui/field";
import { PERIODS, PERIOD_LABEL, type Period } from "@/lib/dashboard";
import { replaceQuery } from "@/lib/use-url-query";
import { cn } from "cn";

/** Period and campus, kept in the address so a view can be shared. The
 *  dashboard's figures are in the browser, so changing them asks the server
 *  nothing (a new period is one /api/q call). `pending`: the new period's
 *  figures are on their way. */
export function DashboardFilters({ period, campus, campuses, pending = false }: { period: Period; campus: string; campuses: { id: string; name: string }[]; pending?: boolean }) {
  function set(key: "period" | "campus", value: string) {
    const next = new URLSearchParams(window.location.search);
    if (!value || (key === "period" && value === "30")) next.delete(key);
    else next.set(key, value);
    replaceQuery(next);
  }
  return (
    <div className={cn("flex flex-wrap items-center gap-2", pending && "opacity-70")}>
      <label htmlFor="dash-period" className="sr-only">
        Period
      </label>
      <select id="dash-period" value={period} onChange={(e) => set("period", e.target.value)} className={cn(inputClass, "h-8 w-auto cursor-pointer pr-8")}>
        {PERIODS.map((p) => (
          <option key={p} value={p}>
            {PERIOD_LABEL[p]}
          </option>
        ))}
      </select>
      {campuses.length > 1 && (
        <>
          <label htmlFor="dash-campus" className="sr-only">
            Campus
          </label>
          <select id="dash-campus" value={campus} onChange={(e) => set("campus", e.target.value)} className={cn(inputClass, "h-8 w-auto cursor-pointer pr-8")}>
            <option value="">All campuses</option>
            {campuses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </>
      )}
    </div>
  );
}

const HIDE_KEY = "assetnxg:dashboard:new-requests-hidden";

/** New requests waiting for a job. Hiding it lasts on this dashboard until
 *  a newer request arrives (02 "Dashboard"). */
function readHidden(): string {
  try {
    return window.localStorage.getItem(HIDE_KEY) ?? "";
  } catch {
    return "";
  }
}
function onStorage(cb: () => void) {
  window.addEventListener("storage", cb);
  return () => window.removeEventListener("storage", cb);
}

export function NewRequestsBanner({ count, newest }: { count: number; newest: string }) {
  // The server can't see this browser's choice: it renders nothing, then the
  // browser shows the banner unless it was hidden at or after `newest`.
  const stored = useSyncExternalStore(onStorage, readHidden, () => "￿");
  const [hiddenNow, setHiddenNow] = useState(false);
  const hidden = hiddenNow || (stored !== "" && stored >= newest);
  if (count === 0 || hidden) return null;
  return (
    <div role="status" className="flex flex-wrap items-center gap-3 rounded-md border border-primary/30 bg-primary-weak px-4 py-3 text-[13.5px] text-primary-strong">
      <Inbox aria-hidden className="size-4 flex-none" />
      <span className="min-w-0 flex-1">
        <span className="font-semibold">{count === 1 ? "1 new service request" : `${count} new service requests`}</span> waiting for a job.
      </span>
      <Link href="/admin/service-requests?view=no_job" className="font-medium underline-offset-2 hover:underline">
        Review
      </Link>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Hide until a new request arrives"
        onClick={() => {
          try {
            window.localStorage.setItem(HIDE_KEY, newest);
          } catch {
            // Private window: hide for this visit only.
          }
          setHiddenNow(true);
        }}
      >
        <X aria-hidden />
      </Button>
    </div>
  );
}

// The chart library is large: it loads after the rest of the dashboard.
const JobsRaisedChartBody = dynamic(() => import("./jobs-raised-chart").then((m) => m.JobsRaisedChartBody), {
  ssr: false,
  loading: () => <Skel className="h-[320px] w-full" />,
});

export function JobsRaisedChart(props: { data: Record<string, string | number>[]; series: Series[]; subtitle: string }) {
  return <JobsRaisedChartBody {...props} />;
}
