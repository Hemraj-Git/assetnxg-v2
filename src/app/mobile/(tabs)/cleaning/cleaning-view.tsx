"use client";

import { useMemo, useState } from "react";
import { CalendarDays, CircleCheck, Play, Sparkles } from "lucide-react";
import { EmptyState, FilterChips, SummaryTile, WorkCard, WorkStatusPill } from "@/components/field";
import { cleaningCounts, cleaningFor, jobDateText, type CleaningFilter } from "@/lib/field-jobs";
import type { FieldJobRow } from "../../jobs/data";
import { longToday } from "../tasks/tasks-view";

// Cleaning (v1 field app, canvas "Cleaning"): the rooms assigned to me, as
// Scheduled / In progress / Completed, each opening the cleaning task.
export function CleaningView({ jobs, today }: { jobs: FieldJobRow[]; today: string }) {
  const [filter, setFilter] = useState<CleaningFilter>("open");
  const counts = useMemo(() => cleaningCounts(jobs), [jobs]);
  const shown = useMemo(() => cleaningFor(jobs, filter), [jobs, filter]);

  return (
    <div className="flex flex-col gap-4 p-4">
      <div>
        <h1 className="m-0 text-[26px] leading-tight font-bold">Cleaning</h1>
        <p className="m-0 text-base text-text-2">{longToday(today)}</p>
      </div>

      <div className="grid grid-cols-3 gap-2.5">
        <SummaryTile count={counts.scheduled} label="Scheduled" icon={CalendarDays} tint="hk" pressed={filter === "scheduled"} onClick={() => setFilter("scheduled")} />
        <SummaryTile count={counts.in_progress} label="In progress" icon={Play} tint="primary" pressed={filter === "in_progress"} onClick={() => setFilter("in_progress")} />
        <SummaryTile count={counts.completed} label="Completed" icon={CircleCheck} tint="success" pressed={filter === "completed"} onClick={() => setFilter("completed")} />
      </div>

      <FilterChips
        label="Show"
        value={filter}
        onChange={setFilter}
        chips={[
          { value: "open", label: "To do", count: counts.open },
          { value: "scheduled", label: "Scheduled", count: counts.scheduled },
          { value: "in_progress", label: "In progress", count: counts.in_progress },
          { value: "completed", label: "Completed", count: counts.completed },
        ]}
      />

      {shown.length === 0 ? (
        <EmptyState icon={filter === "completed" ? CircleCheck : Sparkles} title={filter === "completed" ? "Nothing completed lately" : "All caught up"}>
          {filter === "completed" ? "Rooms you finish show here for 30 days." : "No rooms are waiting for you. New cleaning tasks show up here and on the bell."}
        </EmptyState>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-3 p-0" aria-label="Cleaning tasks">
          {shown.map((j) => {
            const when = jobDateText(j, today);
            const done = j.status === "completed" || j.status === "cancelled";
            const [room, building] = j.place.split(" · ");
            return (
              <li key={j.id}>
                <WorkCard
                  id={j.code ?? "Number pending"}
                  kind="Cleaning"
                  priority={j.priority}
                  title={room || j.title}
                  location={building}
                  due={{ text: room && j.title ? `${j.title} · ${when.text}` : when.text, overdue: when.overdue }}
                  badges={
                    <>
                      <WorkStatusPill value={j.status} />
                      {when.overdue ? <WorkStatusPill value="overdue" /> : null}
                    </>
                  }
                  action={{
                    label: done ? "View" : j.status === "in_progress" ? "Continue" : "Start",
                    variant: done ? "secondary" : "primary",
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
