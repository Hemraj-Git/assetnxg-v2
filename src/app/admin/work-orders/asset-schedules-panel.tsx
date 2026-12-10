"use client";

import { useState, useTransition } from "react";
import { CalendarPlus, CircleStop } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FormMessage, TextField } from "@/components/ui/field";
import { NoticeToast } from "@/components/ui/notice-toast";
import { formatDate } from "@/lib/dates";
import { initialActionState, type ActionState } from "@/lib/form-actions";
import { REPEAT_LABEL } from "@/lib/templates";
import { PENDING_ASSIGNMENT, WORK_STATUS_LABEL, dueText } from "@/lib/work-orders";
import { stopSchedule } from "./schedule-actions";
import type { NotScheduled, ScheduleRow } from "./schedule-data";
import { StartScheduleDialog } from "./start-schedule-dialog";

/** Asset page: its PM schedules (next job for each), the checklists of its
 *  sub-category not yet running ("Not scheduled"), start and stop. */
export function AssetSchedulesPanel({
  schedules,
  notScheduled,
  today,
  retired,
  readOnly = false,
}: {
  schedules: ScheduleRow[];
  notScheduled: NotScheduled[];
  today: string;
  retired: boolean;
  /** No Start or Stop (owner, 10-12-2026: the inventory keepers see assets read only). */
  readOnly?: boolean;
}) {
  const [starting, setStarting] = useState<string | null>(null);
  const [stopping, setStopping] = useState<ScheduleRow | null>(null);
  const [notice, setNotice] = useState<ActionState>(initialActionState);
  const running = schedules.filter((s) => !s.endedAt);
  const ended = schedules.filter((s) => s.endedAt);

  return (
    <div className="flex flex-col gap-3">
      <NoticeToast notice={notice} />
      {running.length === 0 && notScheduled.length === 0 && (
        <p className="text-small text-text-3">
          {retired
            ? "Retired assets run no schedules."
            : "No PM or inspection checklist for this kind of asset yet. Add one in Checklist templates and tick it on the sub-category."}
        </p>
      )}
      {running.length > 0 && (
        <ul className="flex flex-col">
          {running.map((s) => (
            <li key={s.id} className="flex items-start gap-3 border-b border-border py-2 last:border-b-0">
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-cell font-medium">
                  {s.templateTitle}{" "}
                  <span className="font-normal text-text-3">
                    · {s.kind === "inspection" ? "Inspection" : "PM"}
                    {s.repeats ? ` · ${REPEAT_LABEL[s.repeats]}` : ""}
                  </span>
                </span>
                <span className="text-small text-text-3">
                  {s.nextJob
                    ? `${s.nextJob.code ?? PENDING_ASSIGNMENT} · ${WORK_STATUS_LABEL[s.nextJob.status]} · ${formatDate(s.nextJob.dueOn)}${
                        dueText(s.nextJob.dueOn, s.nextJob.status, today) ? ` (${dueText(s.nextJob.dueOn, s.nextJob.status, today).toLowerCase()})` : ""
                      }`
                    : "No open job"}
                </span>
              </span>
              {!readOnly && (
                <Button variant="ghost" size="sm" onClick={() => setStopping(s)} title="Stop this schedule">
                  <CircleStop aria-hidden /> Stop
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {notScheduled.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-text-3 uppercase">Not scheduled</span>
          {notScheduled.map((g) => (
            <div key={g.templateId} className="flex items-center gap-3 rounded-sm border border-dashed border-border-strong px-3 py-2">
              <span className="min-w-0 flex-1 truncate text-cell">
                {g.title} <span className="text-text-3">· {g.kind === "inspection" ? "Inspection" : "PM"} · {REPEAT_LABEL[g.repeats]}</span>
              </span>
              {!readOnly && (
                <Button size="sm" variant="secondary" onClick={() => setStarting(g.templateId)}>
                  <CalendarPlus aria-hidden /> Start
                </Button>
              )}
            </div>
          ))}
        </div>
      )}
      {ended.length > 0 && (
        <details className="text-small text-text-3">
          <summary className="cursor-pointer">Ended schedules ({ended.length})</summary>
          <ul className="mt-1 flex flex-col gap-1">
            {ended.map((s) => (
              <li key={s.id}>
                {s.templateTitle} · ended {formatDate(s.endedAt)} · {s.endReason}
              </li>
            ))}
          </ul>
        </details>
      )}

      {starting && (
        <StartScheduleDialog groups={notScheduled} initialTemplateId={starting} today={today} onClose={() => setStarting(null)} />
      )}
      {stopping && (
        <StopDialog
          schedule={stopping}
          onClose={() => setStopping(null)}
          onDone={(r) => {
            setStopping(null);
            setNotice(r);
          }}
        />
      )}
    </div>
  );
}

function StopDialog({ schedule, onClose, onDone }: { schedule: ScheduleRow; onClose: () => void; onDone: (r: ActionState) => void }) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle className="text-card-title">Stop “{schedule.templateTitle}”?</DialogTitle>
          <DialogDescription>
            Its next job {schedule.nextJob?.status === "in_progress" ? "is already under way and finishes, but no new job follows" : "is cancelled and no new job follows"}. You can start it again later.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <TextField label="Why" name="reason" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Now under the vendor's AMC" />
          {error && <FormMessage tone="error">{error}</FormMessage>}
        </div>
        <DialogFooter>
          <Button type="button" variant="secondary" disabled={pending} onClick={onClose}>
            Keep it running
          </Button>
          <Button
            type="button"
            variant="destructive"
            loading={pending}
            disabled={!reason.trim()}
            onClick={() =>
              start(async () => {
                const r = await stopSchedule(schedule.id, reason);
                if (r.error) setError(r.error);
                else onDone(r);
              })
            }
          >
            Stop schedule
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
