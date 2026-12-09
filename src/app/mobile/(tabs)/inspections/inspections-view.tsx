"use client";

import { useMemo, useState } from "react";
import { CircleCheck, CircleX, ClipboardCheck, Clock, Lock } from "lucide-react";
import { EmptyState, FilterChips, ResultPill, SummaryTile, WorkCard, WorkStatusPill } from "@/components/field";
import { formatDate } from "@/lib/dates";
import { canStartFrom } from "@/lib/work-orders";
import { inspectionCounts, inspectionLock, inspectionsFor, type FieldInspection, type InspectionFilter } from "@/lib/field-inspections";
import { jobDateText } from "@/lib/field-jobs";

export type FieldInspectionRow = FieldInspection & {
  id: string;
  code: string;
  title: string;
  completedOn: string | null;
  assetName: string | null;
  assetCode: string | null;
  place: string;
};

export function InspectionsView({ rows, today }: { rows: FieldInspectionRow[]; today: string }) {
  const [filter, setFilter] = useState<InspectionFilter>("todo");
  const counts = useMemo(() => inspectionCounts(rows, today), [rows, today]);
  const shown = useMemo(() => inspectionsFor(rows, filter), [rows, filter]);

  return (
    <div className="flex flex-col gap-4 p-4">
      <div>
        <h1 className="m-0 text-[26px] leading-tight font-bold">Inspections</h1>
        <p className="m-0 text-base text-text-2">Assigned to you</p>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <SummaryTile count={counts.todo} label="To do" icon={ClipboardCheck} tint="insp" pressed={filter === "todo"} onClick={() => setFilter("todo")} />
        <SummaryTile count={counts.overdue} label="Overdue" icon={Clock} tint="danger" />
        <SummaryTile count={counts.passed} label="Passed" icon={CircleCheck} tint="success" pressed={filter === "passed"} onClick={() => setFilter("passed")} />
        <SummaryTile count={counts.defects} label="Defects found" icon={CircleX} tint="danger" pressed={filter === "defects"} onClick={() => setFilter("defects")} />
      </div>

      <FilterChips
        label="Show"
        value={filter}
        onChange={setFilter}
        chips={[
          { value: "todo", label: "To do", count: counts.todo },
          { value: "passed", label: "Passed", count: counts.passed },
          { value: "defects", label: "Defects", count: counts.defects },
        ]}
      />

      {shown.length === 0 ? (
        <EmptyState icon={ClipboardCheck} title={filter === "todo" ? "Nothing to inspect" : filter === "passed" ? "No passed inspections lately" : "No defects found"}>
          {filter === "todo" ? "Inspections assigned to you show up here and on the bell." : "Inspections you complete show here for 60 days."}
        </EmptyState>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-3 p-0" aria-label="Inspections">
          {shown.map((i) => {
            const done = i.status === "completed";
            const due = done ? { text: `Done ${formatDate(i.completedOn ?? i.dueOn)}`, overdue: false } : jobDateText(i, today);
            const lock = inspectionLock(i, today);
            return (
              <li key={i.id}>
                <WorkCard
                  id={i.code}
                  kind="Inspection"
                  title={i.assetName ?? i.title}
                  assetId={i.assetCode ?? undefined}
                  location={i.place || undefined}
                  due={due}
                  badges={
                    done ? (
                      i.result ? <ResultPill value={i.result} /> : null
                    ) : (
                      <>
                        <WorkStatusPill value={i.status} />
                        {due.overdue ? <WorkStatusPill value="overdue" /> : null}
                      </>
                    )
                  }
                  notice={
                    lock ? (
                      <p className="m-0 flex items-center gap-1.5 text-[15px] font-medium text-text-2">
                        <Lock className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden />
                        Can start from {formatDate(lock)}
                      </p>
                    ) : i.status === "scheduled" && canStartFrom(i.dueOn, i.repeats) ? (
                      // Owner, 09-12-2026: the window's start on every scheduled card.
                      <p className="m-0 text-[14px] text-text-2">Open since {formatDate(canStartFrom(i.dueOn, i.repeats))}</p>
                    ) : undefined
                  }
                  action={{
                    label: done ? "View report" : lock ? "View" : i.status === "in_progress" ? "Continue" : "Start inspection",
                    variant: done || lock ? "secondary" : "primary",
                    href: `/mobile/inspections/${i.id}`,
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
