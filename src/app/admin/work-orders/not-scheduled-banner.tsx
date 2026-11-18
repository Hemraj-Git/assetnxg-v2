"use client";

import { useState } from "react";
import { CalendarClock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatCount } from "@/lib/table-params";
import type { NotScheduled } from "./schedule-data";
import { StartScheduleDialog } from "./start-schedule-dialog";

/** Preventive page: assets whose sub-category has a PM checklist they
 *  aren't running (canvas "Not scheduled" banner). */
export function NotScheduledBanner({ groups, today }: { groups: NotScheduled[]; today: string }) {
  const [open, setOpen] = useState(false);
  const [later, setLater] = useState(false);
  const assets = new Set(groups.flatMap((g) => g.assets.map((a) => a.id))).size;
  if (assets === 0 || later) return null;

  return (
    <>
      <div className="flex flex-wrap items-center gap-3 rounded-md border border-border bg-surface px-4 py-3">
        <CalendarClock aria-hidden className="size-5 flex-none text-text-2" />
        <p className="min-w-0 flex-1 text-cell">
          <span className="font-medium">
            {formatCount(assets)} {assets === 1 ? "asset isn't" : "assets aren't"} scheduled
          </span>{" "}
          <span className="text-text-2">
            for {groups.length === 1 ? `the “${groups[0].title}” checklist` : `${groups.length} PM checklists`} their sub-category uses.
          </span>
        </p>
        <Button variant="ghost" onClick={() => setLater(true)}>
          Later
        </Button>
        <Button onClick={() => setOpen(true)}>Review and schedule</Button>
      </div>
      {open && <StartScheduleDialog groups={groups} today={today} onClose={() => setOpen(false)} />}
    </>
  );
}
