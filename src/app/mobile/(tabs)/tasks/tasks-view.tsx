"use client";

import { useMemo, useState } from "react";
import { CalendarClock, CircleCheck, ClipboardList, Lock, Package, Wrench } from "lucide-react";
import { EmptyState, FilterChips, SummaryTile, Tag, WithVendorTag, WorkCard, WorkStatusPill } from "@/components/field";
import { formatDate } from "@/lib/dates";
import { canStartFrom } from "@/lib/work-orders";
import { JOB_KIND, jobDateText, preventiveLock, taskCounts, tasksFor, type TaskFilter } from "@/lib/field-jobs";
import { cn } from "cn";
import type { FieldJobRow } from "../../jobs/data";

/** "Thursday, 19 November" in the client's time zone. */
export const longToday = (today: string) =>
  new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${today}T00:00:00Z`));

export function TasksView({ jobs, today }: { jobs: FieldJobRow[]; today: string; timeZone: string }) {
  const [filter, setFilter] = useState<TaskFilter>("all");
  const counts = useMemo(() => taskCounts(jobs), [jobs]);
  const shown = useMemo(() => tasksFor(jobs, filter), [jobs, filter]);

  return (
    <div className="flex flex-col gap-4 p-4">
      <div>
        <h1 className="m-0 text-[26px] leading-tight font-bold">Tasks</h1>
        <p className="m-0 text-base text-text-2">{longToday(today)}</p>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <SummaryTile count={counts.open} label="Open work orders" icon={ClipboardList} tint="primary" pressed={filter === "all"} onClick={() => setFilter("all")} />
        <SummaryTile count={counts.preventive} label="PM due" icon={CalendarClock} tint="warning" pressed={filter === "preventive"} onClick={() => setFilter("preventive")} />
        <SummaryTile count={counts.corrective} label="Breakdowns" icon={Wrench} tint="danger" pressed={filter === "corrective"} onClick={() => setFilter("corrective")} />
        <SummaryTile count={counts.completed} label="Completed" icon={CircleCheck} tint="success" pressed={filter === "completed"} onClick={() => setFilter("completed")} />
      </div>

      <FilterChips
        label="Show"
        value={filter}
        onChange={setFilter}
        chips={[
          { value: "all", label: "All", count: counts.open },
          { value: "preventive", label: "Preventive", count: counts.preventive },
          { value: "corrective", label: "Corrective", count: counts.corrective },
          { value: "completed", label: "Completed", count: counts.completed },
        ]}
      />

      {shown.length === 0 ? (
        <EmptyState icon={filter === "completed" ? CircleCheck : ClipboardList} title={filter === "completed" ? "Nothing completed lately" : "All caught up"}>
          {filter === "completed"
            ? "Jobs you complete show here for 30 days."
            : filter === "all"
              ? "No open work is assigned to you. New jobs show up here and on the bell."
              : `No open ${filter === "preventive" ? "preventive" : "breakdown"} jobs.`}
        </EmptyState>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-3 p-0" aria-label="Work orders">
          {shown.map((j) => {
            const due = jobDateText(j, today);
            const lock = preventiveLock(j, today);
            const done = j.status === "completed" || j.status === "cancelled";
            return (
              <li key={j.id}>
                <WorkCard
                  id={j.code ?? "Number pending"}
                  kind={JOB_KIND[j.kind] as "Preventive" | "Breakdown"}
                  priority={j.priority}
                  title={j.assetName ?? j.title}
                  assetId={j.assetCode ?? undefined}
                  location={j.place || undefined}
                  due={due}
                  badges={
                    <>
                      <WorkStatusPill value={j.status} />
                      {due.overdue ? <WorkStatusPill value="overdue" /> : null}
                      {j.withVendor ? <WithVendorTag /> : null}
                      {j.repair ? (
                        <Tag icon={Package} className={cn(j.repair.overdue && "bg-danger-tint text-danger")}>
                          {j.repair.overdue ? "Overdue back from repair" : j.repair.label}
                        </Tag>
                      ) : null}
                    </>
                  }
                  notice={
                    lock ? (
                      <p className="m-0 flex items-center gap-1.5 text-[15px] font-medium text-text-2">
                        <Lock className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden />
                        Can start from {formatDate(lock)}
                      </p>
                    ) : j.status === "scheduled" && canStartFrom(j.dueOn, j.repeats) ? (
                      // Owner, 09-12-2026: the window's start on every scheduled card.
                      <p className="m-0 text-[14px] text-text-2">Open since {formatDate(canStartFrom(j.dueOn, j.repeats))}</p>
                    ) : undefined
                  }
                  action={{
                    label: done ? "View" : lock ? "View" : j.status === "in_progress" ? "Continue" : "Start",
                    variant: done || lock ? "secondary" : "primary",
                    href: `/mobile/jobs/${j.id}`,
                  }}
                />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
